import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware'
import { requireOrgRole } from '../middleware/role.middleware'
import { requireActiveInBio } from '../middleware/quota.middleware'
import {
  getPublicInBio,
  getWorkspaceInBio,
  upsertWorkspaceInBio
} from '../controllers/inbio.controller'

const router = Router()

// Public In-Bio page data (no login required)
router.get('/public/:slug', getPublicInBio)

// Workspace In-Bio management
router.get(
  '/:orgIdOrSlug',
  requireAuth,
  requireOrgRole(['head', 'vice_head', 'bendahara', 'sekretaris', 'member', 'auditor']),
  getWorkspaceInBio
)

router.put(
  '/:orgIdOrSlug',
  requireAuth,
  requireOrgRole(['head', 'vice_head', 'sekretaris']),
  requireActiveInBio,
  upsertWorkspaceInBio
)

export default router

