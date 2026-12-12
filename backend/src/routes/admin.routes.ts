import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware'
import {
  getSystemStats,
  getAllOrgs,
  getOrgExpirationsAdmin,
  setOrgExpirationAdmin,
  grantSubscription,
  getSystemSettings,
  updateSystemSetting,
  getAnnouncementsAdmin,
  createAnnouncement,
  deleteAnnouncement,
  getActiveAnnouncements,
  forceDeleteOrg,
  getSchoolLinkedOrgsAdmin,
  linkOrgsToSchoolAdmin,
  unlinkOrgFromSchoolAdmin,
  createSchoolOrgAdmin,
  getPublicAppInfo,
  updateSystemAppInfo,
  adjustWorkspaceQuotaAdmin
} from '../controllers/admin.controller'
import {
  getAllVouchersAdmin,
  createVoucherAdmin,
  updateVoucherAdmin,
  deleteVoucherAdmin
} from '../controllers/voucher.controller'

const router = Router()

const getAdminEmails = (): string[] => {
  const env = process.env.ADMIN_EMAIL || 'generalrino@gmail.com'
  return env.split(',').map((e) => e.trim().toLowerCase())
}

// Middleware khusus dev / Superadmin
const requireDev = (req: any, res: any, next: any) => {
  if (!req.user?.email || !getAdminEmails().includes(req.user.email.toLowerCase())) {
    return res.status(403).json({ error: 'Access denied: Dev only' })
  }
  next()
}

// === PUBLIC ROUTES ===
// Public endpoint for active announcements & app version info
router.get('/announcements/active', getActiveAnnouncements)
router.get('/app-info', getPublicAppInfo)

// === ADMIN ROUTES ===
router.use(requireAuth)
router.use(requireDev)

// Stats & Orgs & Expirations
router.get('/stats', getSystemStats)
router.get('/orgs', getAllOrgs)
router.get('/expirations', getOrgExpirationsAdmin)
router.post('/orgs/create-school', createSchoolOrgAdmin)
router.delete('/orgs/:id', forceDeleteOrg)

// Subs & Quotas
router.post('/subscriptions/grant', grantSubscription)
router.post('/subscriptions/set-expiration', setOrgExpirationAdmin)
router.post('/quotas/adjust', adjustWorkspaceQuotaAdmin)

// Settings (Maintenance mode etc)
router.get('/settings', getSystemSettings)
router.put('/settings/:key', updateSystemSetting)
router.put('/system-app-info', updateSystemAppInfo)

// Announcements management
router.get('/announcements', getAnnouncementsAdmin)
router.post('/announcements', createAnnouncement)
router.delete('/announcements/:id', deleteAnnouncement)
// School Ekosistem & Ekskul Pairing
router.get('/schools/:schoolId/links', getSchoolLinkedOrgsAdmin)
router.post('/schools/:schoolId/links', linkOrgsToSchoolAdmin)
// Vouchers Management
router.get('/vouchers', getAllVouchersAdmin)
router.post('/vouchers', createVoucherAdmin)
router.put('/vouchers/:id', updateVoucherAdmin)
router.delete('/vouchers/:id', deleteVoucherAdmin)

export default router
