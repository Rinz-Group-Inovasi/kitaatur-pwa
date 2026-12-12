import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware'
import { requireOrgRole } from '../middleware/role.middleware'
import {
  signWorkspaceUpload,
  confirmWorkspaceUpload,
  getWorkspaceQuota
} from '../controllers/storage.controller'

const router = Router()

const ALL_ROLES = ['head', 'vice_head', 'bendahara', 'sekretaris', 'member', 'auditor'] as const

router.get('/:orgIdOrSlug/quota', requireAuth, requireOrgRole([...ALL_ROLES]), getWorkspaceQuota)
router.post('/:orgIdOrSlug/storage/sign', requireAuth, requireOrgRole([...ALL_ROLES]), signWorkspaceUpload)
router.post('/:orgIdOrSlug/storage/confirm', requireAuth, requireOrgRole([...ALL_ROLES]), confirmWorkspaceUpload)

export default router
