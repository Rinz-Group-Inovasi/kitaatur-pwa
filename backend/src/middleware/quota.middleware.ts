import { Response, NextFunction } from 'express'
import { OrganizationRequest } from './role.middleware'
import { prisma } from '../config/db'
import {
  computeInBioStatus,
  ensureWorkspaceQuota,
  isSuperAdminEmail
} from '../services/quota.service'

export async function requireActiveInBio(
  req: OrganizationRequest,
  res: Response,
  next: NextFunction
) {
  const user = req.user
  const orgMember = req.orgMember

  if (!orgMember?.organizationId) {
    return res.status(400).json({ error: 'Informasi organisasi tidak valid' })
  }

  if (isSuperAdminEmail(user?.email)) {
    return next()
  }

  try {
    await ensureWorkspaceQuota(prisma, orgMember.organizationId)
    const quota = await prisma.workspace_quotas.findUnique({
      where: { organization_id: orgMember.organizationId }
    })

    const inBio = computeInBioStatus(
      quota?.in_bio_expires_at,
      quota?.in_bio_grace_until,
      Boolean(quota?.is_unlimited_override)
    )

    if (!inBio.canEdit) {
      return res.status(403).json({
        error:
          inBio.status === 'expired'
            ? 'Langganan In-Bio Link workspace ini telah berakhir melewati masa tenggang. Perpanjang (Rp10.000/bulan) untuk mengaktifkan kembali.'
            : 'Fitur In-Bio Link belum aktif. Aktifkan add-on In-Bio Link (Rp10.000/bulan) untuk mempublikasikan halaman link organisasi Anda.',
        code: 'IN_BIO_EXPIRED',
        quotaType: 'in_bio',
        recommendedAddon: 'in_bio_monthly',
        inBio
      })
    }

    return next()
  } catch (err) {
    console.error('requireActiveInBio middleware error:', err)
    return res.status(500).json({ error: 'Gagal memvalidasi status In-Bio Link' })
  }
}

