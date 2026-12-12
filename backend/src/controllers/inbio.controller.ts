import { Request, Response } from 'express'
import { prisma } from '../config/db'
import { OrganizationRequest } from '../middleware/role.middleware'
import { computeInBioStatus, ensureWorkspaceQuota } from '../services/quota.service'

interface BioLinkItem {
  id: string
  title: string
  url: string
  icon?: string
  active: boolean
}

function sanitizeLinks(raw: unknown): BioLinkItem[] {
  if (!Array.isArray(raw)) return []
  const cleaned: BioLinkItem[] = []
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue
    const title = String((item as any).title || '').trim().slice(0, 100)
    const url = String((item as any).url || '').trim().slice(0, 500)
    if (!title || !/^https?:\/\//i.test(url)) continue
    cleaned.push({
      id: String((item as any).id || `link_${cleaned.length + 1}`).slice(0, 50),
      title,
      url,
      icon: (item as any).icon ? String((item as any).icon).slice(0, 40) : undefined,
      active: (item as any).active !== false
    })
  }
  return cleaned
}

export async function getWorkspaceInBio(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  if (!orgId) return res.status(403).json({ error: 'Akses ditolak' })

  try {
    await ensureWorkspaceQuota(prisma, orgId)
    const [org, quota, bio] = await Promise.all([
      prisma.organizations.findUnique({
        where: { id: orgId },
        select: { id: true, name: true, slug: true, description: true, logo_url: true }
      }),
      prisma.workspace_quotas.findUnique({ where: { organization_id: orgId } }),
      prisma.workspace_in_bio.findUnique({ where: { organization_id: orgId } })
    ])

    if (!org) return res.status(404).json({ error: 'Organisasi tidak ditemukan' })

    const status = computeInBioStatus(
      quota?.in_bio_expires_at,
      quota?.in_bio_grace_until,
      Boolean(quota?.is_unlimited_override)
    )

    return res.status(200).json({
      organization: org,
      status,
      bio: bio || {
        organization_id: org.id,
        custom_slug: org.slug,
        display_title: org.name,
        bio_description: org.description || '',
        links: [],
        theme_config: { accent: '#0087FF', style: 'clean' },
        is_published: false
      }
    })
  } catch (err) {
    console.error('Error fetching workspace In-Bio:', err)
    return res.status(500).json({ error: 'Gagal memuat konfigurasi In-Bio Link' })
  }
}

export async function upsertWorkspaceInBio(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  if (!orgId) return res.status(403).json({ error: 'Akses ditolak' })

  const { custom_slug, display_title, bio_description, links, theme_config, is_published } = req.body || {}

  try {
    const org = await prisma.organizations.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, slug: true }
    })
    if (!org) return res.status(404).json({ error: 'Organisasi tidak ditemukan' })

    const rawSlug = String(custom_slug || org.slug).trim().toLowerCase()
    if (!/^[a-z0-9][a-z0-9-]{2,58}[a-z0-9]$/.test(rawSlug)) {
      return res.status(400).json({
        error: 'Slug In-Bio hanya boleh berisi huruf kecil, angka, dan tanda hubung (4–60 karakter).'
      })
    }

    const sanitizedLinks = sanitizeLinks(links)
    const safeTitle = display_title ? String(display_title).trim().slice(0, 150) : org.name
    const safeDesc = bio_description ? String(bio_description).trim().slice(0, 500) : null
    const safeTheme =
      theme_config && typeof theme_config === 'object' && !Array.isArray(theme_config)
        ? {
            accent:
              typeof theme_config.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(theme_config.accent)
                ? theme_config.accent
                : '#0087FF',
            style: ['clean', 'dark', 'soft'].includes(theme_config.style) ? theme_config.style : 'clean'
          }
        : { accent: '#0087FF', style: 'clean' }

    const saved = await prisma.workspace_in_bio.upsert({
      where: { organization_id: orgId },
      create: {
        organization_id: orgId,
        custom_slug: rawSlug,
        display_title: safeTitle,
        bio_description: safeDesc,
        links: sanitizedLinks as any,
        theme_config: safeTheme as any,
        is_published: Boolean(is_published)
      },
      update: {
        custom_slug: rawSlug,
        display_title: safeTitle,
        bio_description: safeDesc,
        links: sanitizedLinks as any,
        theme_config: safeTheme as any,
        is_published: Boolean(is_published),
        updated_at: new Date()
      }
    })

    return res.status(200).json({
      success: true,
      message: 'Halaman In-Bio Link berhasil disimpan.',
      bio: saved
    })
  } catch (err: any) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'Slug In-Bio sudah digunakan organisasi lain. Pilih slug lain.' })
    }
    console.error('Error saving workspace In-Bio:', err)
    return res.status(500).json({ error: 'Gagal menyimpan konfigurasi In-Bio Link' })
  }
}

export async function getPublicInBio(req: Request, res: Response) {
  const { slug } = req.params
  if (!slug) return res.status(400).json({ error: 'Slug tidak valid' })

  const cleanSlug = slug.trim().toLowerCase()

  try {
    const bio = await prisma.workspace_in_bio.findFirst({
      where: {
        OR: [{ custom_slug: cleanSlug }, { organization: { slug: cleanSlug } }]
      },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo_url: true,
            workspace_quota: true
          }
        }
      }
    })

    if (!bio || !bio.organization) {
      return res.status(404).json({ error: 'Halaman In-Bio Link tidak ditemukan.' })
    }

    const quota = bio.organization.workspace_quota
    const status = computeInBioStatus(
      quota?.in_bio_expires_at,
      quota?.in_bio_grace_until,
      Boolean(quota?.is_unlimited_override)
    )

    if (!status.isPublicAccessible) {
      return res.status(403).json({
        error: 'Halaman In-Bio Link organisasi ini sedang tidak aktif.',
        code: 'IN_BIO_INACTIVE',
        status: status.status,
        organizationName: bio.organization.name
      })
    }

    if (!bio.is_published) {
      return res.status(404).json({ error: 'Halaman In-Bio Link belum dipublikasikan.' })
    }

    const activeLinks = Array.isArray(bio.links)
      ? (bio.links as any[]).filter((l) => l && l.active !== false && l.url)
      : []

    return res.status(200).json({
      organization: {
        name: bio.organization.name,
        slug: bio.organization.slug,
        logo_url: bio.organization.logo_url
      },
      bio: {
        custom_slug: bio.custom_slug,
        display_title: bio.display_title || bio.organization.name,
        bio_description: bio.bio_description,
        links: activeLinks,
        theme_config: bio.theme_config || { accent: '#0087FF', style: 'clean' }
      },
      inBioStatus: status.status
    })
  } catch (err) {
    console.error('Error fetching public In-Bio:', err)
    return res.status(500).json({ error: 'Gagal memuat halaman In-Bio Link' })
  }
}

