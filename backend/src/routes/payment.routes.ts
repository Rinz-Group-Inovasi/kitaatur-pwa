import { Router } from 'express'
import {
  createAddonCheckout,
  createCheckout,
  getAddonCatalog,
  getAddonTransactionById
} from '../controllers/payment.controller'
import { validateVoucher } from '../controllers/voucher.controller'
import { requireAuth } from '../middleware/auth.middleware'

const router = Router()

// Katalog add-on publik (single source of truth harga)
router.get('/addons/catalog', getAddonCatalog)

// Checkout add-on per workspace (wajib JWT & role pengurus)
router.post('/addon-checkout', requireAuth, createAddonCheckout)

// Detail / polling status pembayaran add-on
router.get('/addon/:id', requireAuth, getAddonTransactionById)

// Legacy checkout route (diarahkan ke addon-checkout atau 410 Gone)
router.post('/checkout', requireAuth, createCheckout)

// Validasi kode voucher saat checkout
router.post('/validate-voucher', validateVoucher)

export default router
