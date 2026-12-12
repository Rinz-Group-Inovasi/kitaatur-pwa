import crypto from 'crypto'
import { Response } from 'express'
import { prisma } from '../config/db'
import { OrganizationRequest } from '../middleware/role.middleware'
import {
  QUOTA_DEFAULTS,
  assertStorageQuota,
  getWorkspaceQuotaSummary,
  recordUploadedFile,
  sendQuotaErrorIfApplicable
} from '../services/quota.service'

const ALLOWED_MODULES = new Set([
  'financial_receipt',
  'attendance_proof',
  'leave_proof',
  'letter',
  'inventory',
  'org_logo',
  'in_bio',
  'general'
])

export async function signWorkspaceUpload(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  const actorEmail = req.user?.email
  if (!orgId) return res.status(403).json({ error: 'Akses organisasi ditolak' })

  const { fileSizeBytes, mimeType, module = 'general' } = req.body || {}
  const size = Number(fileSizeBytes)

  if (!Number.isFinite(size) || size <= 0) {
    return res.status(400).json({ error: 'Ukuran file tidak valid' })
  }
  if (size > QUOTA_DEFAULTS.MAX_SINGLE_UPLOAD_BYTES) {
    return res.status(400).json({ error: 'Ukuran file melebihi batas maksimal 10 MB per file' })
  }
  if (mimeType && typeof mimeType === 'string' && !mimeType.startsWith('image/') && mimeType !== 'application/pdf') {
    return res.status(400).json({ error: 'Format file tidak didukung (hanya gambar atau PDF)' })
  }

  const cleanModule = ALLOWED_MODULES.has(String(module)) ? String(module) : 'general'

  try {
    await prisma.$transaction(async (tx) => {
      await assertStorageQuota(tx, orgId, size, actorEmail)
    })

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'djkkckmig'
    const apiKey = process.env.CLOUDINARY_API_KEY
    const apiSecret = process.env.CLOUDINARY_API_SECRET
    const folder = `kitaatur/${orgId}/${cleanModule}`

    if (apiKey && apiSecret) {
      const timestamp = Math.floor(Date.now() / 1000)
      const paramsToSign = `folder=${folder}&timestamp=${timestamp}`
      const signature = crypto
        .createHash('sha1')
        .update(`${paramsToSign}${apiSecret}`)
        .digest('hex')

      return res.status(200).json({
        mode: 'signed',
        cloudName,
        apiKey,
        timestamp,
        signature,
        folder,
        uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`
      })
    }

    // shortcut: falls back to unsigned preset until CLOUDINARY_API_KEY & CLOUDINARY_API_SECRET are configured in backend .env; disable unsigned preset in Cloudinary dashboard once configured
    const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET || process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || 'appweb'
    return res.status(200).json({
      mode: 'unsigned',
      cloudName,
      uploadPreset,
      folder,
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`
    })
  } catch (err) {
    if (sendQuotaErrorIfApplicable(res, err)) return
    console.error('Error signing workspace upload:', err)
    return res.status(500).json({ error: 'Gagal memvalidasi kuota penyimpanan' })
  }
}

export async function confirmWorkspaceUpload(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  const userId = req.user?.id
  const actorEmail = req.user?.email
  if (!orgId) return res.status(403).json({ error: 'Akses organisasi ditolak' })

  const { publicId, secureUrl, bytes, mimeType, module = 'general', entityId } = req.body || {}
  const size = Number(bytes)

  if (!secureUrl || typeof secureUrl !== 'string' || !Number.isFinite(size) || size < 0) {
    return res.status(400).json({ error: 'Data konfirmasi file tidak lengkap' })
  }

  const cleanModule = ALLOWED_MODULES.has(String(module)) ? String(module) : 'general'
  const safeEntityId =
    typeof entityId === 'string' && /^[0-9a-f-]{36}$/i.test(entityId) ? entityId : null

  try {
    const file = await recordUploadedFile({
      organizationId: orgId,
      uploadedBy: userId,
      module: cleanModule,
      entityId: safeEntityId,
      storageKey: String(publicId || secureUrl),
      fileUrl: secureUrl,
      fileSizeBytes: size,
      mimeType: typeof mimeType === 'string' ? mimeType.slice(0, 100) : null,
      actorEmail
    })

    const quota = await getWorkspaceQuotaSummary(orgId)
    return res.status(201).json({
      success: true,
      file: {
        id: file.id,
        file_url: file.file_url,
        file_size_bytes: Number(file.file_size_bytes),
        module: file.module
      },
      storage: quota.storage
    })
  } catch (err) {
    if (sendQuotaErrorIfApplicable(res, err)) return
    console.error('Error confirming workspace upload:', err)
    return res.status(500).json({ error: 'Gagal mencatat penggunaan penyimpanan file' })
  }
}

export async function getWorkspaceQuota(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  if (!orgId) return res.status(403).json({ error: 'Akses organisasi ditolak' })

  try {
    const summary = await getWorkspaceQuotaSummary(orgId)
    return res.status(200).json(summary)
  } catch (err) {
    console.error('Error fetching workspace quota:', err)
    return res.status(500).json({ error: 'Gagal memuat informasi kuota workspace' })
  }
}

