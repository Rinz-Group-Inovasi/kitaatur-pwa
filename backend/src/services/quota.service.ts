import crypto from 'crypto'
import { Response } from 'express'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/db'

export const QUOTA_DEFAULTS = {
  BASE_MEMBER_LIMIT: 30,
  BASE_STORAGE_BYTES: 50 * 1024 * 1024, // 50 MiB
  BASE_FAM_LINK_LIMIT: 3,
  IN_BIO_DURATION_DAYS: 30,
  IN_BIO_GRACE_DAYS: 7,
  FREE_OWNED_WORKSPACE_LIMIT: 2,
  MAX_SINGLE_UPLOAD_BYTES: 10 * 1024 * 1024, // 10 MiB per file
  ROW_OVERHEAD_BYTES: 160
} as const

export type AddonType = 'extra_member' | 'extra_storage' | 'extra_fam_link' | 'in_bio_monthly'

export interface AddonCatalogItem {
  code: AddonType
  name: string
  description: string
  unitPrice: number
  cycle: 'lifetime' | 'monthly'
  memberSlotIncrement?: number
  storageBytesIncrement?: number
  famLinkSlotIncrement?: number
  durationDays?: number
  graceDays?: number
}

export const ADDON_CATALOG: Record<AddonType, AddonCatalogItem> = {
  extra_member: {
    code: 'extra_member',
    name: 'Ekstra Member (+10 Slot)',
    description: 'Tambah 10 slot anggota permanen untuk workspace ini.',
    unitPrice: 20000,
    cycle: 'lifetime',
    memberSlotIncrement: 10
  },
  extra_storage: {
    code: 'extra_storage',
    name: 'Ekstra Penyimpanan (+250 MB)',
    description: 'Tambah 250 MB ruang penyimpanan permanen (file CDN, catatan presensi, & keuangan).',
    unitPrice: 20000,
    cycle: 'lifetime',
    storageBytesIncrement: 250 * 1024 * 1024
  },
  extra_fam_link: {
    code: 'extra_fam_link',
    name: 'Ekstra Fam Link (+3 Cabang)',
    description: 'Tambah 3 slot tautan cabang Fam Link permanen untuk organisasi induk ini.',
    unitPrice: 20000,
    cycle: 'lifetime',
    famLinkSlotIncrement: 3
  },
  in_bio_monthly: {
    code: 'in_bio_monthly',
    name: 'In-Bio Link Khusus (1 Bulan)',
    description: 'Aktifkan halaman In-Bio Link publik khusus workspace selama 30 hari (+7 hari masa tenggang).',
    unitPrice: 10000,
    cycle: 'monthly',
    durationDays: 30,
    graceDays: 7
  }
}

export type QuotaType = 'member' | 'storage' | 'fam_link' | 'in_bio' | 'workspace_create'

export class QuotaExceededError extends Error {
  statusCode = 403
  code: 'QUOTA_EXCEEDED' | 'WORKSPACE_LIMIT_REACHED' | 'IN_BIO_EXPIRED'
  quotaType: QuotaType
  currentUsage: number
  limit: number
  recommendedAddon: AddonType | null

  constructor(params: {
    message: string
    quotaType: QuotaType
    currentUsage: number
    limit: number
    recommendedAddon: AddonType | null
    code?: 'QUOTA_EXCEEDED' | 'WORKSPACE_LIMIT_REACHED' | 'IN_BIO_EXPIRED'
  }) {
    super(params.message)
    this.name = 'QuotaExceededError'
    this.quotaType = params.quotaType
    this.currentUsage = params.currentUsage
    this.limit = params.limit
    this.recommendedAddon = params.recommendedAddon
    this.code = params.code || 'QUOTA_EXCEEDED'
  }

  toResponse() {
    return {
      error: this.message,
      code: this.code,
      quotaType: this.quotaType,
      currentUsage: this.currentUsage,
      limit: this.limit,
      recommendedAddon: this.recommendedAddon
    }
  }
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false
  const env = process.env.ADMIN_EMAIL || 'generalrino@gmail.com'
  return env
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .includes(email.trim().toLowerCase())
}

// Short cache for feature flag `enforce_workspace_quotas` (30s)
let flagCache: { value: boolean; expiresAt: number } | null = null

export function clearQuotaFlagCache() {
  flagCache = null
}

export async function isQuotaEnforcementEnabled(): Promise<boolean> {
  const now = Date.now()
  if (flagCache && flagCache.expiresAt > now) return flagCache.value

  try {
    const flag = await prisma.feature_flags.findUnique({
      where: { key: 'enforce_workspace_quotas' }
    })
    const enabled = flag ? flag.is_enabled : true
    flagCache = { value: enabled, expiresAt: now + 30_000 }
    return enabled
  } catch {
    return true
  }
}

type DbClient = Prisma.TransactionClient | typeof prisma

export async function ensureWorkspaceQuota(db: DbClient, organizationId: string) {
  await db.$executeRawUnsafe(
    `INSERT INTO public.workspace_quotas (organization_id) VALUES ($1::uuid) ON CONFLICT (organization_id) DO NOTHING`,
    organizationId
  )
}

export interface LockedQuotaRow {
  organization_id: string
  extra_member_slots: number
  extra_storage_bytes: bigint
  media_storage_bytes: bigint
  data_storage_bytes: bigint
  extra_fam_link_slots: number
  in_bio_expires_at: Date | null
  in_bio_grace_until: Date | null
  is_unlimited_override: boolean
}

export async function lockWorkspaceQuota(
  tx: Prisma.TransactionClient,
  organizationId: string
): Promise<LockedQuotaRow> {
  await ensureWorkspaceQuota(tx, organizationId)
  const rows = await tx.$queryRawUnsafe<LockedQuotaRow[]>(
    `SELECT organization_id, extra_member_slots, extra_storage_bytes, media_storage_bytes, data_storage_bytes, extra_fam_link_slots, in_bio_expires_at, in_bio_grace_until, is_unlimited_override
     FROM public.workspace_quotas
     WHERE organization_id = $1::uuid
     FOR UPDATE`,
    organizationId
  )
  return rows[0]
}

export function estimateRowBytes(payload: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(payload ?? {}), 'utf8') + QUOTA_DEFAULTS.ROW_OVERHEAD_BYTES
  } catch {
    return 512
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export async function assertMemberQuota(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorEmail?: string | null
) {
  if (isSuperAdminEmail(actorEmail)) return
  if (!(await isQuotaEnforcementEnabled())) return

  const quota = await lockWorkspaceQuota(tx, organizationId)
  if (!quota || quota.is_unlimited_override) return

  // Only counts organization_members; org_guests (tamu/siswa) are explicitly excluded.
  const currentCount = await tx.organization_members.count({
    where: { organization_id: organizationId }
  })
  const limit = QUOTA_DEFAULTS.BASE_MEMBER_LIMIT + Number(quota.extra_member_slots || 0)

  if (currentCount >= limit) {
    throw new QuotaExceededError({
      quotaType: 'member',
      currentUsage: currentCount,
      limit,
      recommendedAddon: 'extra_member',
      message: `Kuota anggota workspace telah mencapai batas maksimal (${currentCount}/${limit}). Beli add-on Ekstra Member (+10 slot) untuk menambahkan anggota baru.`
    })
  }
}

export async function assertFamLinkQuota(
  tx: Prisma.TransactionClient,
  parentOrgId: string,
  actorEmail?: string | null
) {
  if (isSuperAdminEmail(actorEmail)) return
  if (!(await isQuotaEnforcementEnabled())) return

  const quota = await lockWorkspaceQuota(tx, parentOrgId)
  if (!quota || quota.is_unlimited_override) return

  const currentChildrenCount = await tx.organizations.count({
    where: { parent_id: parentOrgId }
  })
  const limit = QUOTA_DEFAULTS.BASE_FAM_LINK_LIMIT + Number(quota.extra_fam_link_slots || 0)

  if (currentChildrenCount >= limit) {
    throw new QuotaExceededError({
      quotaType: 'fam_link',
      currentUsage: currentChildrenCount,
      limit,
      recommendedAddon: 'extra_fam_link',
      message: `Kuota Fam Link organisasi induk telah penuh (${currentChildrenCount}/${limit} cabang). Beli add-on Ekstra Fam Link (+3 cabang) untuk menautkan cabang baru.`
    })
  }
}

export async function assertStorageQuota(
  tx: Prisma.TransactionClient,
  organizationId: string,
  incomingBytes: number,
  actorEmail?: string | null
) {
  if (isSuperAdminEmail(actorEmail)) return
  if (!(await isQuotaEnforcementEnabled())) return

  const org = await tx.organizations.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      parent_id: true,
      parent: { select: { id: true, name: true } }
    }
  })
  if (!org) return

  // Shared family storage: if this org is a branch, pool limit & usage are governed by its parent org
  const rootOrgId = org.parent_id || org.id
  const rootQuota = await lockWorkspaceQuota(tx, rootOrgId)
  if (!rootQuota || rootQuota.is_unlimited_override) return

  // Ensure branch's own quota row also exists before subsequent writes
  if (org.parent_id) {
    await ensureWorkspaceQuota(tx, organizationId)
  }

  const poolRows = await tx.$queryRawUnsafe<Array<{ total_used: bigint }>>(
    `SELECT COALESCE(SUM(wq.media_storage_bytes + wq.data_storage_bytes), 0)::bigint AS total_used
     FROM public.workspace_quotas wq
     JOIN public.organizations o ON o.id = wq.organization_id
     WHERE o.id = $1::uuid OR o.parent_id = $1::uuid`,
    rootOrgId
  )

  const usedBytes = Number(poolRows[0]?.total_used || 0)
  const limitBytes = QUOTA_DEFAULTS.BASE_STORAGE_BYTES + Number(rootQuota.extra_storage_bytes || 0)

  if (usedBytes + Math.max(0, incomingBytes) > limitBytes) {
    const scopeMsg = org.parent_id
      ? `Penyimpanan bersama keluarga (${org.parent?.name || 'Induk'}) sudah penuh (${formatBytes(usedBytes)} / ${formatBytes(limitBytes)}). Minta pengurus Induk menambah Ekstra Penyimpanan (+250 MB).`
      : `Penyimpanan workspace hampir/sudah penuh (${formatBytes(usedBytes)} / ${formatBytes(limitBytes)}). Hapus lampiran lama atau beli add-on Ekstra Penyimpanan (+250 MB).`

    throw new QuotaExceededError({
      quotaType: 'storage',
      currentUsage: usedBytes,
      limit: limitBytes,
      recommendedAddon: 'extra_storage',
      message: scopeMsg
    })
  }
}

export async function assertAndTrackDataWrite(
  organizationId: string,
  payload: unknown,
  actorEmail?: string | null
) {
  const bytes = estimateRowBytes(payload)
  await prisma.$transaction(async (tx) => {
    await assertStorageQuota(tx, organizationId, bytes, actorEmail)
    await tx.$executeRawUnsafe(
      `UPDATE public.workspace_quotas
       SET data_storage_bytes = GREATEST(0, data_storage_bytes + $2::bigint),
           updated_at = timezone('utc'::text, now())
       WHERE organization_id = $1::uuid`,
      organizationId,
      bytes
    )
  })
}

export async function decrementDataStorageBytes(organizationId: string, payload: unknown) {
  const bytes = estimateRowBytes(payload)
  await ensureWorkspaceQuota(prisma, organizationId)
  await prisma.$executeRawUnsafe(
    `UPDATE public.workspace_quotas
     SET data_storage_bytes = GREATEST(0, data_storage_bytes - $2::bigint),
         updated_at = timezone('utc'::text, now())
     WHERE organization_id = $1::uuid`,
    organizationId,
    bytes
  )
}

export async function recordUploadedFile(params: {
  organizationId: string
  uploadedBy?: string | null
  module: string
  entityId?: string | null
  storageKey: string
  fileUrl: string
  fileSizeBytes: number
  mimeType?: string | null
  actorEmail?: string | null
}) {
  const safeBytes = Math.max(0, Math.round(params.fileSizeBytes))
  return prisma.$transaction(async (tx) => {
    await assertStorageQuota(tx, params.organizationId, safeBytes, params.actorEmail)

    const fileRecord = await tx.workspace_files.create({
      data: {
        organization_id: params.organizationId,
        uploaded_by: params.uploadedBy || null,
        module: params.module,
        entity_id: params.entityId || null,
        storage_provider: 'cloudinary',
        storage_key: params.storageKey,
        file_url: params.fileUrl,
        file_size_bytes: BigInt(safeBytes),
        mime_type: params.mimeType || null
      }
    })

    await tx.$executeRawUnsafe(
      `UPDATE public.workspace_quotas
       SET media_storage_bytes = media_storage_bytes + $2::bigint,
           updated_at = timezone('utc'::text, now())
       WHERE organization_id = $1::uuid`,
      params.organizationId,
      safeBytes
    )

    return fileRecord
  })
}

async function destroyCloudinaryAsset(publicId: string): Promise<void> {
  const apiKey = process.env.CLOUDINARY_API_KEY
  const apiSecret = process.env.CLOUDINARY_API_SECRET
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
  if (!apiKey || !apiSecret || !cloudName || !publicId) return

  try {
    const timestamp = Math.floor(Date.now() / 1000)
    const sigBase = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`
    const signature = crypto.createHash('sha1').update(sigBase).digest('hex')

    const body = new URLSearchParams({
      public_id: publicId,
      timestamp: String(timestamp),
      api_key: apiKey,
      signature
    })

    await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
      method: 'POST',
      body
    })
  } catch (err) {
    console.error('[Storage] Failed to destroy Cloudinary asset:', publicId, err)
  }
}

export async function removeWorkspaceFileByUrl(organizationId: string, fileUrl?: string | null) {
  if (!fileUrl) return
  try {
    const files = await prisma.workspace_files.findMany({
      where: { organization_id: organizationId, file_url: fileUrl }
    })
    if (files.length === 0) return

    let totalBytes = 0
    for (const f of files) {
      totalBytes += Number(f.file_size_bytes || 0)
      await destroyCloudinaryAsset(f.storage_key)
    }

    await prisma.$transaction(async (tx) => {
      await tx.workspace_files.deleteMany({
        where: { id: { in: files.map((f) => f.id) } }
      })
      if (totalBytes > 0) {
        await ensureWorkspaceQuota(tx, organizationId)
        await tx.$executeRawUnsafe(
          `UPDATE public.workspace_quotas
           SET media_storage_bytes = GREATEST(0, media_storage_bytes - $2::bigint),
               updated_at = timezone('utc'::text, now())
           WHERE organization_id = $1::uuid`,
          organizationId,
          totalBytes
        )
      }
    })
  } catch (err) {
    console.error('[Storage] Failed removing workspace file accounting:', err)
  }
}

export interface InBioStatusInfo {
  status: 'inactive' | 'active' | 'grace_period' | 'expired'
  isPublicAccessible: boolean
  canEdit: boolean
  expiresAt: string | null
  graceUntil: string | null
  daysLeft: number
  graceDaysLeft: number
}

export function computeInBioStatus(
  expiresAt?: Date | null,
  graceUntil?: Date | null,
  isUnlimitedOverride = false
): InBioStatusInfo {
  if (isUnlimitedOverride) {
    return {
      status: 'active',
      isPublicAccessible: true,
      canEdit: true,
      expiresAt: null,
      graceUntil: null,
      daysLeft: 9999,
      graceDaysLeft: 0
    }
  }

  if (!expiresAt) {
    return {
      status: 'inactive',
      isPublicAccessible: false,
      canEdit: false,
      expiresAt: null,
      graceUntil: null,
      daysLeft: 0,
      graceDaysLeft: 0
    }
  }

  const now = Date.now()
  const expMs = new Date(expiresAt).getTime()
  const graceMs = graceUntil
    ? new Date(graceUntil).getTime()
    : expMs + QUOTA_DEFAULTS.IN_BIO_GRACE_DAYS * 24 * 60 * 60 * 1000

  if (now <= expMs) {
    return {
      status: 'active',
      isPublicAccessible: true,
      canEdit: true,
      expiresAt: new Date(expMs).toISOString(),
      graceUntil: new Date(graceMs).toISOString(),
      daysLeft: Math.max(0, Math.ceil((expMs - now) / (1000 * 60 * 60 * 24))),
      graceDaysLeft: QUOTA_DEFAULTS.IN_BIO_GRACE_DAYS
    }
  }

  if (now <= graceMs) {
    return {
      status: 'grace_period',
      isPublicAccessible: true,
      canEdit: true,
      expiresAt: new Date(expMs).toISOString(),
      graceUntil: new Date(graceMs).toISOString(),
      daysLeft: 0,
      graceDaysLeft: Math.max(0, Math.ceil((graceMs - now) / (1000 * 60 * 60 * 24)))
    }
  }

  return {
    status: 'expired',
    isPublicAccessible: false,
    canEdit: false,
    expiresAt: new Date(expMs).toISOString(),
    graceUntil: new Date(graceMs).toISOString(),
    daysLeft: 0,
    graceDaysLeft: 0
  }
}

export async function applyAddonPurchaseInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string
    addonType: AddonType
    quantity: number
  }
): Promise<{ entitlementExpiresAt: Date | null }> {
  const quota = await lockWorkspaceQuota(tx, params.organizationId)
  const qty = Math.max(1, Math.floor(params.quantity))
  const item = ADDON_CATALOG[params.addonType]

  if (!item) {
    throw new Error(`Unknown addon_type: ${params.addonType}`)
  }

  if (params.addonType === 'extra_member') {
    const addSlots = qty * (item.memberSlotIncrement || 10)
    await tx.$executeRawUnsafe(
      `UPDATE public.workspace_quotas
       SET extra_member_slots = extra_member_slots + $2,
           updated_at = timezone('utc'::text, now())
       WHERE organization_id = $1::uuid`,
      params.organizationId,
      addSlots
    )
    return { entitlementExpiresAt: null }
  }

  if (params.addonType === 'extra_storage') {
    const addBytes = qty * (item.storageBytesIncrement || 250 * 1024 * 1024)
    await tx.$executeRawUnsafe(
      `UPDATE public.workspace_quotas
       SET extra_storage_bytes = extra_storage_bytes + $2::bigint,
           updated_at = timezone('utc'::text, now())
       WHERE organization_id = $1::uuid`,
      params.organizationId,
      addBytes
    )
    return { entitlementExpiresAt: null }
  }

  if (params.addonType === 'extra_fam_link') {
    const addSlots = qty * (item.famLinkSlotIncrement || 3)
    await tx.$executeRawUnsafe(
      `UPDATE public.workspace_quotas
       SET extra_fam_link_slots = extra_fam_link_slots + $2,
           updated_at = timezone('utc'::text, now())
       WHERE organization_id = $1::uuid`,
      params.organizationId,
      addSlots
    )
    return { entitlementExpiresAt: null }
  }

  // in_bio_monthly: stack from GREATEST(existing expires_at, now) so early renewals keep remaining days
  const now = new Date()
  const baseDate = quota?.in_bio_expires_at && new Date(quota.in_bio_expires_at) > now
    ? new Date(quota.in_bio_expires_at)
    : now
  const durationDays = qty * (item.durationDays || QUOTA_DEFAULTS.IN_BIO_DURATION_DAYS)
  const newExpiresAt = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000)
  const newGraceUntil = new Date(
    newExpiresAt.getTime() + (item.graceDays || QUOTA_DEFAULTS.IN_BIO_GRACE_DAYS) * 24 * 60 * 60 * 1000
  )

  await tx.$executeRawUnsafe(
    `UPDATE public.workspace_quotas
     SET in_bio_expires_at = $2::timestamptz,
         in_bio_grace_until = $3::timestamptz,
         updated_at = timezone('utc'::text, now())
     WHERE organization_id = $1::uuid`,
    params.organizationId,
    newExpiresAt,
    newGraceUntil
  )

  return { entitlementExpiresAt: newExpiresAt }
}

export async function getWorkspaceQuotaSummary(organizationId: string) {
  await ensureWorkspaceQuota(prisma, organizationId)

  const orgMeta = await prisma.organizations.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      slug: true,
      parent_id: true,
      parent: { select: { id: true, name: true, slug: true } }
    }
  })

  const isBranch = Boolean(orgMeta?.parent_id)
  const storageRootOrgId = orgMeta?.parent_id || organizationId
  if (isBranch) {
    await ensureWorkspaceQuota(prisma, storageRootOrgId)
  }

  const [quota, rootQuota, memberCount, famLinkCount, poolStorageRows, recentTransactions] = await Promise.all([
    prisma.workspace_quotas.findUnique({ where: { organization_id: organizationId } }),
    isBranch
      ? prisma.workspace_quotas.findUnique({ where: { organization_id: storageRootOrgId } })
      : Promise.resolve(null),
    prisma.organization_members.count({ where: { organization_id: organizationId } }),
    isBranch ? Promise.resolve(0) : prisma.organizations.count({ where: { parent_id: organizationId } }),
    prisma.$queryRawUnsafe<Array<{ total_media: bigint; total_data: bigint }>>(
      `SELECT
         COALESCE(SUM(wq.media_storage_bytes), 0)::bigint AS total_media,
         COALESCE(SUM(wq.data_storage_bytes), 0)::bigint AS total_data
       FROM public.workspace_quotas wq
       JOIN public.organizations o ON o.id = wq.organization_id
       WHERE o.id = $1::uuid OR o.parent_id = $1::uuid`,
      storageRootOrgId
    ),
    prisma.addon_transactions.findMany({
      where: { organization_id: organizationId },
      orderBy: { created_at: 'desc' },
      take: 20,
      include: {
        purchaser: { select: { id: true, full_name: true, email: true } }
      }
    })
  ])

  const effectiveStorageQuota = isBranch ? rootQuota || quota : quota
  const extraMembers = Number(quota?.extra_member_slots || 0)
  const extraStorageBytes = Number(effectiveStorageQuota?.extra_storage_bytes || 0)
  const ownMediaBytes = Number(quota?.media_storage_bytes || 0)
  const ownDataBytes = Number(quota?.data_storage_bytes || 0)
  const ownUsedStorageBytes = ownMediaBytes + ownDataBytes

  const poolMediaBytes = Number(poolStorageRows[0]?.total_media || 0)
  const poolDataBytes = Number(poolStorageRows[0]?.total_data || 0)
  const usedStorageBytes = poolMediaBytes + poolDataBytes
  const limitStorageBytes = QUOTA_DEFAULTS.BASE_STORAGE_BYTES + extraStorageBytes

  const extraFamLinks = isBranch ? 0 : Number(quota?.extra_fam_link_slots || 0)
  const isUnlimited = Boolean(quota?.is_unlimited_override)
  const isStorageUnlimited = Boolean(effectiveStorageQuota?.is_unlimited_override)

  const memberLimit = QUOTA_DEFAULTS.BASE_MEMBER_LIMIT + extraMembers
  const famLinkLimit = isBranch ? 0 : QUOTA_DEFAULTS.BASE_FAM_LINK_LIMIT + extraFamLinks
  const storagePercent =
    !isStorageUnlimited && limitStorageBytes > 0
      ? Math.min(100, Math.round((usedStorageBytes / limitStorageBytes) * 100))
      : 0

  return {
    organizationId,
    isBranch,
    parent: orgMeta?.parent || null,
    isUnlimitedOverride: isUnlimited,
    members: {
      used: memberCount,
      base: QUOTA_DEFAULTS.BASE_MEMBER_LIMIT,
      extra: extraMembers,
      limit: memberLimit,
      percentUsed: isUnlimited ? 0 : Math.min(100, Math.round((memberCount / memberLimit) * 100))
    },
    storage: {
      usedBytes: usedStorageBytes,
      ownUsedBytes: ownUsedStorageBytes,
      mediaBytes: poolMediaBytes,
      dataBytes: poolDataBytes,
      baseBytes: QUOTA_DEFAULTS.BASE_STORAGE_BYTES,
      extraBytes: extraStorageBytes,
      limitBytes: limitStorageBytes,
      percentUsed: storagePercent,
      isUnlimitedOverride: isStorageUnlimited,
      isSharedFromParent: isBranch,
      isSharedWithBranches: !isBranch && famLinkCount > 0,
      sharedOwner: orgMeta?.parent || (orgMeta ? { id: orgMeta.id, name: orgMeta.name, slug: orgMeta.slug } : null),
      warningLevel: isStorageUnlimited
        ? 'ok'
        : storagePercent >= 95
          ? 'critical'
          : storagePercent >= 80
            ? 'warning'
            : 'ok'
    },
    famLinks: {
      used: famLinkCount,
      base: isBranch ? 0 : QUOTA_DEFAULTS.BASE_FAM_LINK_LIMIT,
      extra: extraFamLinks,
      limit: famLinkLimit,
      isBranchBlocked: isBranch,
      percentUsed:
        isBranch || isUnlimited || famLinkLimit <= 0
          ? 0
          : Math.min(100, Math.round((famLinkCount / famLinkLimit) * 100))
    },
    inBio: computeInBioStatus(quota?.in_bio_expires_at, quota?.in_bio_grace_until, isUnlimited),
    catalog: Object.values(ADDON_CATALOG),
    transactions: recentTransactions.map((t) => ({
      id: t.id,
      addon_type: t.addon_type,
      quantity: t.quantity,
      unit_price: Number(t.unit_price),
      original_amount: Number(t.original_amount),
      discount_amount: Number(t.discount_amount),
      ppn_amount: Number(t.ppn_amount),
      payment_fee: Number(t.payment_fee),
      amount_paid: Number(t.amount_paid),
      voucher_code: t.voucher_code,
      status: t.status,
      kitapay_transaction_id: t.kitapay_transaction_id,
      applied_at: t.applied_at,
      entitlement_expires_at: t.entitlement_expires_at,
      created_at: t.created_at,
      purchased_by: t.purchaser
    }))
  }
}

export async function reconcileAllWorkspacesStorage(targetOrgId?: string): Promise<number> {
  const orgWhere = targetOrgId ? `WHERE o.id = $1::uuid` : ''
  const params = targetOrgId ? [targetOrgId] : []

  // Exact PostgreSQL tuple storage for attendance & financial tables + workspace_files ledger
  const sql = `
    WITH orgs AS (
      SELECT id FROM public.organizations o ${orgWhere}
    ),
    data_sizes AS (
      SELECT o.id AS organization_id,
        COALESCE((SELECT SUM(pg_column_size(t)) FROM public.financial_records t WHERE t.organization_id = o.id), 0) +
        COALESCE((SELECT SUM(pg_column_size(t)) FROM public.goals t WHERE t.organization_id = o.id), 0) +
        COALESCE((SELECT SUM(pg_column_size(gt)) FROM public.goal_transactions gt JOIN public.goals g ON g.id = gt.goal_id WHERE g.organization_id = o.id), 0) +
        COALESCE((SELECT SUM(pg_column_size(t)) FROM public.attendance t WHERE t.organization_id = o.id), 0) +
        COALESCE((SELECT SUM(pg_column_size(t)) FROM public.attendance_sessions t WHERE t.organization_id = o.id), 0) +
        COALESCE((SELECT SUM(pg_column_size(ga)) FROM public.guest_attendance ga JOIN public.attendance_sessions s ON s.id = ga.session_id WHERE s.organization_id = o.id), 0) +
        COALESCE((SELECT SUM(pg_column_size(t)) FROM public.guest_leaves t WHERE t.organization_id = o.id), 0) +
        COALESCE((SELECT SUM(pg_column_size(t)) FROM public.meeting_minutes t WHERE t.organization_id = o.id), 0) AS data_bytes,
        COALESCE((SELECT SUM(wf.file_size_bytes) FROM public.workspace_files wf WHERE wf.organization_id = o.id), 0) AS media_bytes
      FROM orgs o
    )
    INSERT INTO public.workspace_quotas (organization_id, data_storage_bytes, media_storage_bytes, updated_at)
    SELECT organization_id, data_bytes, media_bytes, timezone('utc'::text, now())
    FROM data_sizes
    ON CONFLICT (organization_id) DO UPDATE
    SET data_storage_bytes = EXCLUDED.data_storage_bytes,
        media_storage_bytes = EXCLUDED.media_storage_bytes,
        updated_at = timezone('utc'::text, now())
  `

  const affected = await prisma.$executeRawUnsafe(sql, ...params)
  return Number(affected || 0)
}

export function sendQuotaErrorIfApplicable(res: Response, err: unknown): boolean {
  if (err instanceof QuotaExceededError) {
    res.status(err.statusCode).json(err.toResponse())
    return true
  }
  return false
}

