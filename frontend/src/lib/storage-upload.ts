import { api } from './api'

export interface WorkspaceUploadOptions {
  orgSlug?: string | null
  module?: string
  preset?: string
}

export interface WorkspaceUploadResult {
  secureUrl: string
  publicId: string
  bytes: number
}

/**
 * Extracts orgSlug from a Next.js pathname like `/org/himpunan-it/financial`
 */
export function detectOrgSlugFromPath(pathname?: string | null): string | null {
  if (!pathname) return null
  const match = pathname.match(/^\/(?:dashboard\/)?org\/([^/]+)/)
  if (!match) return null
  const candidate = match[1]
  if (candidate === 'create') return null
  return candidate
}

/**
 * Uploads a file via backend-authorized Cloudinary flow when `orgSlug` is present
 * (enforces workspace 2 GB hard limit & records `workspace_files`), or falls back
 * to standard personal upload when outside an organization workspace.
 */
export async function uploadWorkspaceFile(
  file: File,
  options: WorkspaceUploadOptions = {}
): Promise<WorkspaceUploadResult> {
  const { orgSlug, module = 'general', preset = 'appweb' } = options

  // 1. If inside a workspace, authorize & check storage quota on backend first
  if (orgSlug) {
    const signRes = await api.post(`/org/${orgSlug}/storage/sign`, {
      fileSizeBytes: file.size,
      mimeType: file.type,
      module
    })

    const signData = signRes.data
    const formData = new FormData()
    formData.append('file', file)
    if (signData.folder) formData.append('folder', signData.folder)

    if (signData.mode === 'signed') {
      formData.append('api_key', signData.apiKey)
      formData.append('timestamp', String(signData.timestamp))
      formData.append('signature', signData.signature)
    } else {
      formData.append('upload_preset', signData.uploadPreset || preset)
    }

    const uploadUrl =
      signData.uploadUrl ||
      `https://api.cloudinary.com/v1_1/${signData.cloudName || 'djkkckmig'}/auto/upload`

    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      body: formData
    })
    const uploaded = await uploadRes.json()

    if (!uploaded.secure_url) {
      throw new Error(uploaded.error?.message || 'Gagal mengunggah file ke server penyimpanan')
    }

    const actualBytes = Number(uploaded.bytes || file.size || 0)

    // 2. Confirm upload so backend records `workspace_files` and increments `media_storage_bytes`
    await api.post(`/org/${orgSlug}/storage/confirm`, {
      publicId: uploaded.public_id || uploaded.secure_url,
      secureUrl: uploaded.secure_url,
      bytes: actualBytes,
      mimeType: file.type || null,
      module
    })

    return {
      secureUrl: uploaded.secure_url,
      publicId: uploaded.public_id || uploaded.secure_url,
      bytes: actualBytes
    }
  }

  // Personal / non-org upload fallback
  const formData = new FormData()
  formData.append('file', file)
  formData.append('upload_preset', process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || preset)
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'djkkckmig'

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: formData
  })
  const data = await res.json()
  if (!data.secure_url) {
    throw new Error(data.error?.message || 'Gagal mengunggah gambar')
  }

  return {
    secureUrl: data.secure_url,
    publicId: data.public_id || data.secure_url,
    bytes: Number(data.bytes || file.size || 0)
  }
}

