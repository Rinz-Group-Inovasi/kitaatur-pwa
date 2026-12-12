import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware'
import { requireOrgRole } from '../middleware/role.middleware'
import {
  getOrgFinancialRecords,
  getOrgFinancialSummary,
  createOrgFinancialRecord,
  deleteOrgFinancialRecord,
  getOrgFinancialRecordById,
  getPublicInvoiceById
} from '../controllers/financial.controller'
import { generateFinancialInsight } from '../controllers/ai.controller'
import {
  createDuesQrisPayment,
  getDuesQrisPaymentStatus,
  getKasDigitalSummary,
  activateKasQris,
  deactivateKasQris,
  requestOrgWithdrawal
} from '../controllers/kas-digital.controller'

const router = Router()

// PUBLIC ROUTE: Ambil invoice tanpa login
router.get('/public/invoice/:recordId', getPublicInvoiceById)

// Seluruh rute keuangan di bawah ini memerlukan otentikasi JWT
router.use(requireAuth)

// A. Ambil riwayat kas organisasi (Semua role pengurus & anggota - READ-ONLY TETAP BISA DIAKSES SAAT KADALUWARSA)
router.get('/:orgIdOrSlug', requireOrgRole(['head', 'bendahara', 'sekretaris', 'member', 'auditor']), getOrgFinancialRecords)

// B. Ambil summary & data grafik bulanan (Semua role pengurus & anggota - READ-ONLY TETAP BISA DIAKSES SAAT KADALUWARSA)
router.get('/:orgIdOrSlug/summary', requireOrgRole(['head', 'bendahara', 'sekretaris', 'member', 'auditor']), getOrgFinancialSummary)

// Hanya Bendahara yang bisa mencatat dan menghapus kas (Freemium - fitur inti terbuka penuh, dijaga storage quota)
router.post('/:orgIdOrSlug', requireOrgRole(['bendahara']), createOrgFinancialRecord)
router.delete('/:orgIdOrSlug/:recordId', requireOrgRole(['bendahara']), deleteOrgFinancialRecord)

// E. Ambil satu transaksi (Semua anggota bisa melihat)
router.get('/:orgIdOrSlug/record/:recordId', requireOrgRole(['head', 'bendahara', 'sekretaris', 'member', 'auditor']), getOrgFinancialRecordById)

// F. Generate AI Insight
router.post('/:orgIdOrSlug/ai-insight', requireOrgRole(['head', 'bendahara', 'sekretaris', 'member', 'auditor']), generateFinancialInsight)

// G. Pembayaran Tagihan Kas In-App (QRIS KitaPay) & Penarikan Dana Bendahara (KitaPay)
router.post('/:orgIdOrSlug/dues/qris', requireOrgRole(['head', 'vice_head', 'bendahara', 'sekretaris', 'member', 'auditor']), createDuesQrisPayment)
router.get('/:orgIdOrSlug/dues/qris/:paymentId', requireOrgRole(['head', 'vice_head', 'bendahara', 'sekretaris', 'member', 'auditor']), getDuesQrisPaymentStatus)
router.get('/:orgIdOrSlug/kas-digital', requireOrgRole(['head', 'vice_head', 'bendahara', 'sekretaris', 'member', 'auditor']), getKasDigitalSummary)
router.post('/:orgIdOrSlug/kas-digital/activate', requireOrgRole(['bendahara']), activateKasQris)
router.post('/:orgIdOrSlug/kas-digital/deactivate', requireOrgRole(['bendahara']), deactivateKasQris)
router.post('/:orgIdOrSlug/kas-digital/withdraw', requireOrgRole(['bendahara']), requestOrgWithdrawal)

export default router
