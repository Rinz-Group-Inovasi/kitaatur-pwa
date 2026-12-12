import { Request, Response } from 'express'
import { prisma } from '../config/db'
import {
  computeInBioStatus,
  ensureWorkspaceQuota,
  getWorkspaceQuotaSummary,
  QUOTA_DEFAULTS
} from '../services/quota.service'
import { sendBroadcastWebPush } from './notification.controller'
import { clearSubCache } from '../middleware/subscription.middleware'

// 1. Get System Stats
export async function getSystemStats(req: Request, res: Response) {
  try {
    const [totalUsers, totalOrgs, activeSubs, incomeRecords] = await Promise.all([
      prisma.profiles.count(),
      prisma.organizations.count(),
      prisma.subscriptions.count({ where: { status: 'active' } }),
      prisma.financial_records.aggregate({
        _sum: { amount: true },
        where: { type: 'income' }
      })
    ]);
    
    return res.status(200).json({
      totalUsers,
      totalOrgs,
      activeSubs,
      totalIncome: incomeRecords._sum.amount || 0
    })
  } catch (err) {
    console.error('Error fetching stats:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 2. Get All Organizations (with their owners and latest subscription)
export async function getAllOrgs(req: Request, res: Response) {
  try {
    const orgs = await prisma.organizations.findMany({
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
            family_code: true
          }
        },
        owner: {
          include: {
            subscriptions: {
              orderBy: { created_at: 'desc' },
              take: 1
            }
          }
        },
        organization_members: {
          include: {
            profile: {
              include: {
                subscriptions: {
                  where: { status: 'active' },
                  orderBy: { expires_at: 'desc' },
                  take: 1
                }
              }
            }
          }
        },
        _count: {
          select: {
            organization_members: true,
            school_links_as_school: true
          }
        }
      },
      orderBy: { created_at: 'desc' }
    })

    const mappedOrgs = orgs.map(org => {
      // If owner has no subscription, check if any member has an active subscription
      if (!org.owner?.subscriptions?.length && org.organization_members?.length) {
        for (const m of org.organization_members) {
          if (m.profile?.subscriptions?.length) {
            return {
              ...org,
              owner: {
                ...org.owner,
                subscriptions: m.profile.subscriptions
              }
            }
          }
        }
      }
      return org
    })

    return res.status(200).json(mappedOrgs)
  } catch (err) {
    console.error('Error fetching orgs:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 2b. Create School Organization directly from Admin Panel
export async function createSchoolOrgAdmin(req: Request, res: Response) {
  const user = (req as any).user
  const { name, slug, owner_email } = req.body

  if (!name || !slug) {
    return res.status(400).json({ error: 'Nama dan Slug sekolah wajib diisi.' })
  }

  const cleanSlug = slug.toLowerCase().trim().replace(/[^a-z0-9-]/g, '-')

  try {
    const existing = await prisma.organizations.findUnique({
      where: { slug: cleanSlug }
    })
    if (existing) {
      return res.status(400).json({ error: 'Slug organisasi ini sudah digunakan. Gunakan slug lain.' })
    }

    let ownerId: string | null = null

    if (owner_email && owner_email.trim()) {
      const targetProfile = await prisma.profiles.findFirst({
        where: { email: { equals: owner_email.trim(), mode: 'insensitive' } }
      })
      if (targetProfile && targetProfile.id !== user?.id) {
        ownerId = targetProfile.id
      }
    }

    const org = await prisma.$transaction(async (tx) => {
      const newOrg = await tx.organizations.create({
        data: {
          name,
          slug: cleanSlug,
          owner_id: ownerId,
          is_edu: true,
          edu_pin: '1234'
        }
      })

      // Hanya daftarkan anggota jika owner_email diisi dan bukan admin itu sendiri
      if (ownerId) {
        await tx.organization_members.create({
          data: {
            organization_id: newOrg.id,
            profile_id: ownerId,
            role: 'head'
          }
        })
      }

      // Admin tidak didaftarkan sebagai anggota (Vanish Mode: bisa akses dan kelola tanpa tercatat sebagai anggota)
      return newOrg
    })

    return res.status(201).json({
      success: true,
      message: `Organisasi Sekolah ${org.name} berhasil dibuat!`,
      org
    })
  } catch (err: any) {
    console.error('Error creating school org admin:', err)
    return res.status(500).json({ error: err.message || 'Gagal membuat organisasi sekolah.' })
  }
}

// 3. Manage Subscriptions Manually
export async function grantSubscription(req: Request, res: Response) {
  const { profile_id, plan_type } = req.body
  try {
    const end_date = new Date()
    end_date.setFullYear(end_date.getFullYear() + 1)

    const sub = await prisma.subscriptions.create({
      data: {
        profile_id,
        plan_type,
        status: 'active',
        starts_at: new Date(),
        expires_at: end_date
      }
    })
    return res.status(200).json({ message: 'Subscription granted successfully', sub })
  } catch (err) {
    console.error('Error granting sub:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 3b. Get All Organizations Freemium Quota, Add-ons & In-Bio Status (replaces legacy expirations view)
export async function getOrgExpirationsAdmin(req: Request, res: Response) {
  try {
    const orgs = await prisma.organizations.findMany({
      include: {
        workspace_quota: true,
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
            family_code: true,
            workspace_quota: true
          }
        },
        children: {
          select: {
            id: true,
            name: true,
            slug: true,
            workspace_quota: true
          }
        },
        owner: {
          select: {
            id: true,
            full_name: true,
            email: true
          }
        },
        _count: {
          select: {
            organization_members: true,
            children: true,
            school_links_as_school: true
          }
        }
      },
      orderBy: { created_at: 'desc' }
    })

    // Precompute shared family storage usage per root org in O(N)
    const poolUsageByRoot = new Map<string, number>()
    for (const org of orgs) {
      const rootId = org.parent_id || org.id
      const ownBytes =
        Number(org.workspace_quota?.media_storage_bytes || 0) +
        Number(org.workspace_quota?.data_storage_bytes || 0)
      poolUsageByRoot.set(rootId, (poolUsageByRoot.get(rootId) || 0) + ownBytes)
    }

    const results = orgs.map((org) => {
      const isSchool = Boolean(org.is_edu || (org._count?.school_links_as_school || 0) > 0)
      const isBranch = Boolean(org.parent_id && org.parent)
      const q = org.workspace_quota
      const storageQ = isBranch ? org.parent?.workspace_quota || q : q

      const isUnlimited = Boolean(q?.is_unlimited_override)
      const isStorageUnlimited = Boolean(storageQ?.is_unlimited_override)

      const membersUsed = org._count?.organization_members || 0
      const extraMembers = Number(q?.extra_member_slots || 0)
      const memberLimit = QUOTA_DEFAULTS.BASE_MEMBER_LIMIT + extraMembers
      const memberPercent = isUnlimited ? 0 : Math.min(100, Math.round((membersUsed / memberLimit) * 100))

      const rootId = org.parent_id || org.id
      const ownBytes = Number(q?.media_storage_bytes || 0) + Number(q?.data_storage_bytes || 0)
      const poolUsedBytes = poolUsageByRoot.get(rootId) || ownBytes
      const extraStorageBytes = Number(storageQ?.extra_storage_bytes || 0)
      const limitStorageBytes = QUOTA_DEFAULTS.BASE_STORAGE_BYTES + extraStorageBytes
      const storagePercent = isStorageUnlimited
        ? 0
        : Math.min(100, Math.round((poolUsedBytes / limitStorageBytes) * 100))

      const famUsed = isBranch ? 0 : org._count?.children || 0
      const extraFam = isBranch ? 0 : Number(q?.extra_fam_link_slots || 0)
      const famLimit = isBranch ? 0 : QUOTA_DEFAULTS.BASE_FAM_LINK_LIMIT + extraFam

      const inBio = computeInBioStatus(q?.in_bio_expires_at, q?.in_bio_grace_until, isUnlimited)

      const hasAddon = extraMembers > 0 || extraStorageBytes > 0 || extraFam > 0 || inBio.status !== 'inactive'
      const isNearLimit = !isUnlimited && (memberPercent >= 80 || storagePercent >= 80)

      let status: 'unlimited' | 'near_limit' | 'in_bio_grace' | 'addon_active' | 'freemium' = 'freemium'
      if (isUnlimited) status = 'unlimited'
      else if (inBio.status === 'grace_period') status = 'in_bio_grace'
      else if (isNearLimit) status = 'near_limit'
      else if (hasAddon) status = 'addon_active'

      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logo_url: org.logo_url,
        is_edu: org.is_edu,
        is_school: isSchool,
        created_at: org.created_at,
        owner_id: org.owner_id,
        owner_name: org.owner?.full_name || null,
        owner_email: org.owner?.email || null,
        status,
        is_unlimited_override: isUnlimited,
        is_branch: isBranch,
        is_linked_family: isBranch,
        family_code: org.parent?.family_code || org.family_code || null,
        parent_id: org.parent_id || null,
        parent_name: org.parent?.name || null,
        parent_slug: org.parent?.slug || null,
        members_count: membersUsed,
        member_limit: memberLimit,
        extra_member_slots: extraMembers,
        member_percent: memberPercent,
        storage_used_bytes: poolUsedBytes,
        storage_own_bytes: ownBytes,
        storage_limit_bytes: limitStorageBytes,
        extra_storage_mb: Math.round(extraStorageBytes / (1024 * 1024)),
        extra_storage_gb: Number((extraStorageBytes / (1024 * 1024 * 1024)).toFixed(2)),
        storage_percent: storagePercent,
        storage_shared_from_parent: isBranch,
        storage_shared_with_branches: !isBranch && famUsed > 0,
        fam_links_used: famUsed,
        fam_links_limit: famLimit,
        extra_fam_link_slots: extraFam,
        in_bio: inBio
      }
    })

    const priority: Record<string, number> = {
      near_limit: 1,
      in_bio_grace: 2,
      addon_active: 3,
      freemium: 4,
      unlimited: 5
    }
    results.sort((a, b) => {
      const pDiff = (priority[a.status] || 99) - (priority[b.status] || 99)
      if (pDiff !== 0) return pDiff
      return b.member_percent - a.member_percent
    })

    return res.status(200).json(results)
  } catch (err: any) {
    console.error('Error fetching admin workspace quotas:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 3c. Set / Extend Organization Subscription Expiration
export async function setOrgExpirationAdmin(req: Request, res: Response) {
  const { org_id, profile_id, plan_type, expires_at, days } = req.body

  try {
    let targetProfileId = profile_id

    // If only org_id is provided, find owner_id
    if (!targetProfileId && org_id) {
      const org = await prisma.organizations.findUnique({
        where: { id: org_id }
      })
      if (!org) {
        return res.status(404).json({ error: 'Organisasi tidak ditemukan' })
      }
      if (!org.owner_id) {
        return res.status(400).json({ error: 'Organisasi ini belum memiliki akun pemilik/owner.' })
      }
      targetProfileId = org.owner_id
    }

    if (!targetProfileId) {
      return res.status(400).json({ error: 'Profile ID pemilik atau Org ID wajib disertakan.' })
    }

    // Calculate expiry date
    let targetExpiry: Date
    const now = new Date()

    if (expires_at) {
      targetExpiry = new Date(expires_at)
    } else if (days !== undefined && Number(days) > 0) {
      const existingActiveSub = await prisma.subscriptions.findFirst({
        where: {
          profile_id: targetProfileId,
          status: 'active',
          expires_at: { gt: now }
        },
        orderBy: { expires_at: 'desc' }
      })

      const baseDate = existingActiveSub ? new Date(existingActiveSub.expires_at) : now
      targetExpiry = new Date(baseDate.getTime() + Number(days) * 24 * 60 * 60 * 1000)
    } else {
      targetExpiry = new Date(now)
      targetExpiry.setFullYear(targetExpiry.getFullYear() + 1)
    }

    const sub = await prisma.subscriptions.create({
      data: {
        profile_id: targetProfileId,
        plan_type: plan_type || 'plus',
        status: 'active',
        starts_at: now,
        expires_at: targetExpiry,
        amount_paid: 0
      }
    })

    clearSubCache(org_id)

    return res.status(200).json({
      success: true,
      message: `Masa aktif langganan berhasil diperbarui hingga ${targetExpiry.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}!`,
      subscription: sub
    })
  } catch (err: any) {
    console.error('Error setting org expiration:', err)
    return res.status(500).json({ error: err.message || 'Gagal mengatur masa kadaluwarsa langganan' })
  }
}

// 4. Get System Settings (for maintenance)
export async function getSystemSettings(req: Request, res: Response) {
  try {
    const settings = await prisma.$queryRawUnsafe('SELECT * FROM public.system_settings')
    return res.status(200).json(settings)
  } catch (err) {
    console.error('Error fetching settings:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 5. Update System Settings (Toggle Maintenance)
export async function updateSystemSetting(req: Request, res: Response) {
  const { key } = req.params
  const { value, description } = req.body
  try {
    const setting = await prisma.$queryRawUnsafe(
      `INSERT INTO public.system_settings (key, value, description, updated_at) 
       VALUES ($1, $2::jsonb, $3, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, description = $3, updated_at = NOW()
       RETURNING *`,
      key, JSON.stringify(value), description || null
    )
    return res.status(200).json({ message: 'Setting updated successfully', setting })
  } catch (err) {
    console.error('Error updating setting:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 6. Announcements
export async function getAnnouncementsAdmin(req: Request, res: Response) {
  try {
    const announcements = await prisma.$queryRawUnsafe('SELECT * FROM public.announcements ORDER BY created_at DESC')
    return res.status(200).json(announcements)
  } catch (err) {
    console.error('Error fetching announcements:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

export async function createAnnouncement(req: Request, res: Response) {
  const { title, content, type, starts_at, ends_at } = req.body
  try {
    const rows: any = await prisma.$queryRawUnsafe(
      `INSERT INTO public.announcements (title, content, type, starts_at, ends_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
       title, content, type || 'info', starts_at ? new Date(starts_at) : null, ends_at ? new Date(ends_at) : null
    )
    const announcement = Array.isArray(rows) ? rows[0] : rows

    // 1. Broadcast ke dalam daftar notifikasi (public.notifications) seluruh pengguna aktif
    try {
      await prisma.$executeRawUnsafe(
        `INSERT INTO public.notifications (id, profile_id, title, body, is_read, created_at)
         SELECT gen_random_uuid(), id, $1, $2, false, NOW()
         FROM public.profiles`,
        `[Pengumuman] ${title}`,
        content
      )
    } catch (notifErr) {
      console.error('Error inserting broadcast notifications for all profiles:', notifErr)
    }

    // 2. Kirim Web Push Notification ke seluruh perangkat yang berlangganan push
    sendBroadcastWebPush(`[Pengumuman] ${title}`, content, '/notifications').catch(err => {
      console.error('Error sending broadcast push notification:', err)
    })

    return res.status(201).json(announcement)
  } catch (err) {
    console.error('Error creating announcement:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

export async function deleteAnnouncement(req: Request, res: Response) {
  const { id } = req.params
  try {
    await prisma.$executeRawUnsafe('DELETE FROM public.announcements WHERE id = $1::uuid', id)
    return res.status(200).json({ message: 'Announcement deleted' })
  } catch (err) {
    console.error('Error deleting announcement:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 7. Get Active Announcements for Public
export async function getActiveAnnouncements(req: Request, res: Response) {
  try {
    const announcements = await prisma.$queryRawUnsafe(
      `SELECT * FROM public.announcements 
       WHERE is_active = true 
       AND (starts_at IS NULL OR starts_at <= NOW())
       AND (ends_at IS NULL OR ends_at >= NOW())
       ORDER BY created_at DESC`
    )
    return res.status(200).json(announcements)
  } catch (err) {
    console.error('Error fetching public announcements:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 8. Hard Delete Org
export async function forceDeleteOrg(req: Request, res: Response) {
  const { id } = req.params
  try {
    await prisma.organizations.delete({ where: { id } })
    return res.status(200).json({ message: 'Organization deleted' })
  } catch (err) {
    console.error('Error deleting org:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 9. Get School Linked Orgs (Admin)
export async function getSchoolLinkedOrgsAdmin(req: Request, res: Response) {
  const { schoolId } = req.params
  try {
    const school = await prisma.organizations.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, slug: true, logo_url: true }
    })

    if (!school) {
      return res.status(404).json({ error: 'Sekolah tidak ditemukan' })
    }

    const linkedLinks = await prisma.school_linked_orgs.findMany({
      where: { school_org_id: schoolId },
      include: {
        linked_org: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo_url: true,
            created_at: true,
            _count: {
              select: { organization_members: true }
            }
          }
        }
      },
      orderBy: { created_at: 'asc' }
    })

    const linkedOrgIds = linkedLinks.map(l => l.linked_org_id)
    linkedOrgIds.push(schoolId) // Jangan masukkan sekolah itu sendiri

    // Ambil daftar organisasi yang belum ditautkan untuk opsi penambahan
    const availableOrgs = await prisma.organizations.findMany({
      where: {
        id: { notIn: linkedOrgIds }
      },
      select: {
        id: true,
        name: true,
        slug: true,
        logo_url: true,
        _count: {
          select: { organization_members: true }
        }
      },
      orderBy: { name: 'asc' }
    })

    return res.status(200).json({
      school,
      linked_orgs: linkedLinks.map(l => ({
        link_id: l.id,
        linked_at: l.created_at,
        ...l.linked_org
      })),
      available_orgs: availableOrgs
    })
  } catch (err) {
    console.error('Error getting school links admin:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 10. Link Orgs to School (Admin)
export async function linkOrgsToSchoolAdmin(req: Request, res: Response) {
  const { schoolId } = req.params
  const { org_ids } = req.body

  if (!Array.isArray(org_ids) || org_ids.length === 0) {
    return res.status(400).json({ error: 'Pilih minimal satu organisasi untuk ditautkan.' })
  }

  try {
    const school = await prisma.organizations.findUnique({
      where: { id: schoolId }
    })

    if (!school) {
      return res.status(404).json({ error: 'Sekolah tidak ditemukan.' })
    }

    // Tautkan setiap org_id ke schoolId (abaikan jika self-linking)
    const validOrgIds = org_ids.filter(id => id !== schoolId)

    await Promise.all(
      validOrgIds.map(async (targetOrgId) => {
        try {
          await prisma.school_linked_orgs.upsert({
            where: {
              school_org_id_linked_org_id: {
                school_org_id: schoolId,
                linked_org_id: targetOrgId
              }
            },
            create: {
              school_org_id: schoolId,
              linked_org_id: targetOrgId
            },
            update: {}
          })
        } catch (e) {
          // Abaikan duplicate
        }
      })
    )

    return res.status(200).json({
      success: true,
      message: `Berhasil menautkan ${validOrgIds.length} organisasi ke ${school.name}`
    })
  } catch (err) {
    console.error('Error linking orgs to school admin:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 11. Unlink Org from School (Admin)
export async function unlinkOrgFromSchoolAdmin(req: Request, res: Response) {
  const { schoolId, orgId } = req.params
  try {
    await prisma.school_linked_orgs.deleteMany({
      where: {
        school_org_id: schoolId,
        linked_org_id: orgId
      }
    })

    return res.status(200).json({
      success: true,
      message: 'Tautan organisasi berhasil dilepas.'
    })
  } catch (err) {
    console.error('Error unlinking org from school admin:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 12. Public App Info (Version, Build, Environment, License)
export async function getPublicAppInfo(req: Request, res: Response) {
  try {
    const results = await prisma.$queryRawUnsafe<any[]>(
      "SELECT key, value, updated_at FROM public.system_settings WHERE key IN ('app_version', 'app_build_number', 'app_environment', 'app_license')"
    )

    let version = '3.0.1'
    let buildNumber = '20261101.0608'
    let environment = 'Production (Beta)'
    let license = 'Organisasi Terdaftar'

    results.forEach((r) => {
      let val = r.value
      if (typeof val === 'string') {
        try {
          val = JSON.parse(val)
        } catch {
          val = val.replace(/^"|"$/g, '')
        }
      }
      if (val !== undefined && val !== null) {
        const clean = String(val).replace(/^"|"$/g, '')
        if (r.key === 'app_version') version = clean
        if (r.key === 'app_build_number') buildNumber = clean
        if (r.key === 'app_environment') environment = clean
        if (r.key === 'app_license') license = clean
      }
    })

    return res.status(200).json({
      version,
      buildNumber,
      environment,
      license
    })
  } catch (err) {
    console.error('Error fetching public app info:', err)
    return res.status(200).json({
      version: '3.0.1',
      buildNumber: '20261101.0608',
      environment: 'Production (Beta)',
      license: 'Organisasi Terdaftar'
    })
  }
}

// Helper: Generate build number berdasarkan timestamp (YYYYMMDD.HHmm)
function generateBuildNumber() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const date = String(now.getDate()).padStart(2, '0')
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  return `${year}${month}${date}.${hours}${minutes}`
}

// 13. Update System App Info (Admin: Version, Auto Build Number, Environment, License)
export async function updateSystemAppInfo(req: Request, res: Response) {
  const { version, environment, license, customBuildNumber } = req.body

  try {
    const finalVersion = (version && String(version).trim()) || '3.0.1'
    const finalEnv = (environment && String(environment).trim()) || 'Production (Beta)'
    const finalLicense = (license && String(license).trim()) || 'Organisasi Terdaftar'
    // Tiap kali disimpan, build number otomatis baru (atau pakai custom jika diisi)
    const finalBuildNumber = (customBuildNumber && String(customBuildNumber).trim()) || generateBuildNumber()

    await prisma.$transaction([
      prisma.$executeRawUnsafe(
        `INSERT INTO public.system_settings (key, value, description, updated_at)
         VALUES ('app_version', to_jsonb($1::text), 'Versi aplikasi saat ini', NOW())
         ON CONFLICT (key) DO UPDATE SET value = to_jsonb($1::text), updated_at = NOW()`,
        finalVersion
      ),
      prisma.$executeRawUnsafe(
        `INSERT INTO public.system_settings (key, value, description, updated_at)
         VALUES ('app_build_number', to_jsonb($1::text), 'Nomor build aplikasi', NOW())
         ON CONFLICT (key) DO UPDATE SET value = to_jsonb($1::text), updated_at = NOW()`,
        finalBuildNumber
      ),
      prisma.$executeRawUnsafe(
        `INSERT INTO public.system_settings (key, value, description, updated_at)
         VALUES ('app_environment', to_jsonb($1::text), 'Status lingkungan sistem', NOW())
         ON CONFLICT (key) DO UPDATE SET value = to_jsonb($1::text), updated_at = NOW()`,
        finalEnv
      ),
      prisma.$executeRawUnsafe(
        `INSERT INTO public.system_settings (key, value, description, updated_at)
         VALUES ('app_license', to_jsonb($1::text), 'Lisensi pengguna sistem', NOW())
         ON CONFLICT (key) DO UPDATE SET value = to_jsonb($1::text), updated_at = NOW()`,
        finalLicense
      )
    ])

    return res.status(200).json({
      success: true,
      message: 'Pengaturan sistem aplikasi berhasil diperbarui!',
      appInfo: {
        version: finalVersion,
        buildNumber: finalBuildNumber,
        environment: finalEnv,
        license: finalLicense
      }
    })
  } catch (err: any) {
    console.error('Error updating system app info:', err)
    return res.status(500).json({ error: 'Gagal memperbarui pengaturan sistem aplikasi.' })
  }
}

// 14. Admin: Kelola & Override Kuota Workspace (Freemium + Add-ons)
export async function adjustWorkspaceQuotaAdmin(req: Request, res: Response) {
  const {
    org_id,
    extra_member_slots,
    extra_storage_mb,
    extra_storage_gb,
    extra_fam_link_slots,
    in_bio_days,
    is_unlimited_override
  } = req.body || {}

  if (!org_id) {
    return res.status(400).json({ error: 'org_id wajib diisi' })
  }

  try {
    await ensureWorkspaceQuota(prisma, org_id)
    const current = await prisma.workspace_quotas.findUnique({ where: { organization_id: org_id } })
    if (!current) {
      return res.status(404).json({ error: 'Workspace quota tidak ditemukan' })
    }

    const nextData: any = { updated_at: new Date() }
    if (extra_member_slots !== undefined) {
      nextData.extra_member_slots = Math.max(0, Math.floor(Number(extra_member_slots)))
    }
    if (extra_storage_mb !== undefined) {
      nextData.extra_storage_bytes = BigInt(Math.max(0, Math.round(Number(extra_storage_mb) * 1024 * 1024)))
    } else if (extra_storage_gb !== undefined) {
      nextData.extra_storage_bytes = BigInt(Math.max(0, Math.round(Number(extra_storage_gb) * 1024 * 1024 * 1024)))
    }
    if (extra_fam_link_slots !== undefined) {
      nextData.extra_fam_link_slots = Math.max(0, Math.floor(Number(extra_fam_link_slots)))
    }
    if (is_unlimited_override !== undefined) {
      nextData.is_unlimited_override = Boolean(is_unlimited_override)
    }
    if (in_bio_days !== undefined && Number(in_bio_days) > 0) {
      const now = new Date()
      const base = current.in_bio_expires_at && current.in_bio_expires_at > now ? current.in_bio_expires_at : now
      const exp = new Date(base.getTime() + Number(in_bio_days) * 24 * 60 * 60 * 1000)
      nextData.in_bio_expires_at = exp
      nextData.in_bio_grace_until = new Date(exp.getTime() + QUOTA_DEFAULTS.IN_BIO_GRACE_DAYS * 24 * 60 * 60 * 1000)
    }

    await prisma.workspace_quotas.update({
      where: { organization_id: org_id },
      data: nextData
    })

    const summary = await getWorkspaceQuotaSummary(org_id)
    return res.status(200).json({ success: true, quota: summary })
  } catch (err: any) {
    console.error('Error adjusting workspace quota:', err)
    return res.status(500).json({ error: 'Gagal memperbarui kuota workspace', details: err.message })
  }
}


