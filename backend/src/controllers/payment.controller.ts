import { Request, Response } from 'express'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/db'
import {
  ADDON_CATALOG,
  AddonType,
  applyAddonPurchaseInTx,
  ensureWorkspaceQuota,
  isSuperAdminEmail
} from '../services/quota.service'

const BILLING_ROLES = new Set(['head', 'vice_head', 'bendahara'])

export async function getAddonCatalog(_req: Request, res: Response) {
  return res.status(200).json({
    freemium: {
      baseMembers: 30,
      baseStorageBytes: 50 * 1024 * 1024,
      baseFamLinks: 3,
      freeOwnedWorkspaces: 2
    },
    addons: Object.values(ADDON_CATALOG)
  })
}

async function resolveVoucher(voucherCode: string | undefined, basePrice: number, targetCode: string) {
  let discountAmount = 0
  let appliedVoucher: any = null

  if (!voucherCode || typeof voucherCode !== 'string' || !voucherCode.trim()) {
    return { discountAmount, appliedVoucher }
  }

  const cleanCode = voucherCode.trim().toUpperCase()
  const vouchers = await prisma.$queryRawUnsafe<any[]>(
    `SELECT * FROM public.vouchers WHERE UPPER(code) = $1 AND is_active = true LIMIT 1`,
    cleanCode
  )

  if (!vouchers || vouchers.length === 0) {
    return { discountAmount, appliedVoucher }
  }

  const v = vouchers[0]
  const now = new Date()
  const isNotExpired =
    (!v.starts_at || new Date(v.starts_at) <= now) &&
    (!v.expires_at || new Date(v.expires_at) >= now)
  const isUnderLimit =
    v.usage_limit === null ||
    v.usage_limit === undefined ||
    Number(v.used_count) < Number(v.usage_limit)
  const meetsMinPurchase = basePrice >= (Number(v.min_purchase_amount) || 0)

  const appPlans = (v.applicable_plans || 'all').trim().toLowerCase()
  const targetLower = targetCode.toLowerCase()
  const planAllowed =
    appPlans === 'all' ||
    appPlans === 'addon' ||
    appPlans.split(',').some((p: string) => {
      const clean = p.trim()
      return clean === 'addon' || targetLower.includes(clean)
    })

  if (isNotExpired && isUnderLimit && meetsMinPurchase && planAllowed) {
    const discountVal = Number(v.discount_value) || 0
    if (v.discount_type === 'percentage') {
      const rawDiscount = (basePrice * discountVal) / 100
      const maxDiscount = v.max_discount_amount ? Number(v.max_discount_amount) : null
      discountAmount = maxDiscount ? Math.min(rawDiscount, maxDiscount) : rawDiscount
    } else {
      discountAmount = Math.min(discountVal, basePrice)
    }

    discountAmount = Math.min(Math.round(discountAmount), basePrice)
    appliedVoucher = v
  }

  return { discountAmount, appliedVoucher }
}

export async function createAddonCheckout(req: any, res: Response) {
  const userId = req.user?.id
  const userEmail = req.user?.email
  if (!userId) {
    return res.status(401).json({ error: 'Harap masuk terlebih dahulu' })
  }

  const { organizationId, orgIdOrSlug, addonType, quantity = 1, voucherCode } = req.body || {}
  const targetOrgParam = String(organizationId || orgIdOrSlug || '').trim()

  if (!targetOrgParam) {
    return res.status(400).json({ error: 'Workspace target wajib dipilih' })
  }

  if (!addonType || !(addonType in ADDON_CATALOG)) {
    return res.status(400).json({ error: 'Jenis add-on tidak valid' })
  }

  const qty = Math.floor(Number(quantity))
  if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
    return res.status(400).json({ error: 'Jumlah unit add-on harus antara 1 sampai 50' })
  }

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetOrgParam)
    const org = await prisma.organizations.findFirst({
      where: isUuid ? { id: targetOrgParam } : { slug: targetOrgParam },
      select: {
        id: true,
        name: true,
        slug: true,
        owner_id: true,
        parent_id: true,
        parent: { select: { id: true, name: true, slug: true } }
      }
    })

    if (!org) {
      return res.status(404).json({ error: 'Workspace tidak ditemukan' })
    }

    // Cabang tidak boleh memiliki cabang lagi (dilarang beli extra_fam_link) dan storage-nya shared dari Induk
    if (org.parent_id && addonType === 'extra_fam_link') {
      return res.status(400).json({
        error: `Organisasi cabang (${org.name}) tidak dapat menaungi cabang lain sehingga tidak memerlukan add-on Fam Link.`
      })
    }

    if (org.parent_id && addonType === 'extra_storage') {
      return res.status(400).json({
        error: `Penyimpanan ${org.name} berbagi langsung dari Induk (${org.parent?.name || 'Induk'}). Tambahkan Ekstra Penyimpanan (+250 MB) melalui workspace Induk.`
      })
    }

    // Authorize: Superadmin, owner, or head/vice_head/bendahara
    if (!isSuperAdminEmail(userEmail) && org.owner_id !== userId) {
      const membership = await prisma.organization_members.findUnique({
        where: {
          organization_id_profile_id: {
            organization_id: org.id,
            profile_id: userId
          }
        },
        select: { role: true }
      })
      if (!membership || !BILLING_ROLES.has(membership.role)) {
        return res.status(403).json({
          error: 'Hanya Ketua, Wakil Ketua, atau Bendahara yang dapat membeli add-on workspace ini'
        })
      }
    }

    const catalogItem = ADDON_CATALOG[addonType as AddonType]
    // Server-side authoritative pricing (never trust client amount)
    const unitPrice = catalogItem.unitPrice
    const basePrice = unitPrice * qty

    const { discountAmount, appliedVoucher } = await resolveVoucher(voucherCode, basePrice, catalogItem.code)
    const discountedBasePrice = Math.max(0, basePrice - discountAmount)
    const ppn = Math.round(discountedBasePrice * 0.11)
    const netSubtotal = discountedBasePrice + ppn
    const shortOrg = org.id.replace(/-/g, '').slice(0, 8)
    const externalId = `addon_${catalogItem.code}_${shortOrg}_${Date.now()}`

    // Case 1: 100% free via voucher -> apply immediately and atomically
    if (netSubtotal <= 0) {
      const created = await prisma.$transaction(async (tx) => {
        await ensureWorkspaceQuota(tx, org.id)
        const { entitlementExpiresAt } = await applyAddonPurchaseInTx(tx, {
          organizationId: org.id,
          addonType: catalogItem.code,
          quantity: qty
        })

        const addonTx = await tx.addon_transactions.create({
          data: {
            organization_id: org.id,
            purchased_by: userId,
            addon_type: catalogItem.code,
            quantity: qty,
            unit_price: new Prisma.Decimal(unitPrice),
            original_amount: new Prisma.Decimal(basePrice + ppn),
            voucher_code: appliedVoucher?.code || null,
            discount_amount: new Prisma.Decimal(discountAmount),
            ppn_amount: new Prisma.Decimal(ppn),
            payment_fee: new Prisma.Decimal(0),
            amount_paid: new Prisma.Decimal(0),
            status: 'paid',
            external_id: externalId,
            payment_url: 'FREE_VOUCHER_100',
            applied_at: new Date(),
            entitlement_expires_at: entitlementExpiresAt
          }
        })

        if (appliedVoucher) {
          await tx.$executeRawUnsafe(
            `UPDATE public.vouchers SET used_count = used_count + 1 WHERE id = $1::uuid`,
            appliedVoucher.id
          )
        }

        return addonTx
      })

      return res.status(200).json({
        success: true,
        isFree: true,
        orderId: externalId,
        addonTransactionId: created.id,
        subscriptionId: created.id,
        discountAmount,
        finalAmount: 0,
        message: `Selamat! Add-on ${catalogItem.name} (x${qty}) langsung aktif untuk ${org.name}.`
      })
    }

    // Case 2: Paid via KitaPay
    const merchantId = process.env.KITAPAY_MERCHANT_ID
    const apiKey = process.env.KITAPAY_API_KEY
    const targetWebhookUrl =
      process.env.KITAPAY_WEBHOOK_URL ||
      'https://kitaatur-sept-production.up.railway.app/api/webhooks/kitapay'

    if (!merchantId || !apiKey) {
      console.error('KITAPAY_MERCHANT_ID or KITAPAY_API_KEY is not defined in .env')
      return res.status(500).json({ error: 'Payment gateway belum dikonfigurasi dengan benar' })
    }

    const userProfile = await prisma.profiles.findUnique({ where: { id: userId } })
    const realEmail = userProfile?.email || userEmail || 'user@kitaatur.com'

    const baseUrl = process.env.KITAPAY_API_URL || 'http://localhost:4000'
    const response = await fetch(`${baseUrl}/api/payments/create`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        merchantId,
        amount: Number(netSubtotal),
        chargeFeeToCustomer: true,
        externalId,
        targetWebhookUrl,
        customerEmail: realEmail,
        customerWhatsapp: '081234567890',
        paymentMethod: 'qris'
      })
    })

    const result: any = await response.json()
    if (!response.ok || !result.success || !result.transactionId) {
      console.error('KitaPay Addon Error:', result)
      throw new Error('Gagal mendapatkan respon pembayaran dari KitaPay')
    }

    const { transactionId, qrisString: qrString, amount: resultAmount } = result
    const expectedFee = netSubtotal <= 100000 ? 1500 : Math.ceil(netSubtotal / 0.985) - netSubtotal
    const chargedAmount = Number(resultAmount || netSubtotal + expectedFee)
    const paymentFee = Math.max(0, chargedAmount - netSubtotal)
    const paymentExpiresAt = new Date(Date.now() + 60 * 60 * 1000)

    const createdTx = await prisma.addon_transactions.create({
      data: {
        organization_id: org.id,
        purchased_by: userId,
        addon_type: catalogItem.code,
        quantity: qty,
        unit_price: new Prisma.Decimal(unitPrice),
        original_amount: new Prisma.Decimal(basePrice + ppn),
        voucher_code: appliedVoucher?.code || null,
        discount_amount: new Prisma.Decimal(discountAmount),
        ppn_amount: new Prisma.Decimal(ppn),
        payment_fee: new Prisma.Decimal(paymentFee),
        amount_paid: new Prisma.Decimal(chargedAmount),
        status: 'unpaid',
        kitapay_transaction_id: transactionId,
        external_id: externalId,
        payment_url: qrString || '',
        payment_expires_at: paymentExpiresAt
      }
    })

    return res.status(200).json({
      success: true,
      transactionId,
      orderId: externalId,
      addonTransactionId: createdTx.id,
      subscriptionId: createdTx.id, // compatibility with /payment/[id] route
      qrisString: qrString || '',
      organization: { id: org.id, name: org.name, slug: org.slug },
      addon: {
        type: catalogItem.code,
        name: catalogItem.name,
        quantity: qty,
        unitPrice
      },
      discountAmount,
      ppnAmount: ppn,
      subtotalAmount: netSubtotal,
      paymentFee,
      finalAmount: chargedAmount
    })
  } catch (err: any) {
    console.error('Error creating addon checkout:', err?.message || err)
    return res.status(500).json({ error: err?.message || 'Gagal membuat tagihan add-on' })
  }
}

export async function getAddonTransactionById(req: any, res: Response) {
  const userId = req.user?.id
  const userEmail = req.user?.email
  const { id } = req.params

  if (!id) {
    return res.status(400).json({ error: 'ID transaksi wajib diisi' })
  }

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    const tx = await prisma.addon_transactions.findFirst({
      where: isUuid
        ? { OR: [{ id }, { kitapay_transaction_id: id }, { external_id: id }] }
        : { OR: [{ kitapay_transaction_id: id }, { external_id: id }] },
      include: {
        organization: { select: { id: true, name: true, slug: true } },
        purchaser: { select: { id: true, full_name: true, email: true } }
      }
    })

    if (!tx) {
      return res.status(404).json({ error: 'Transaksi add-on tidak ditemukan' })
    }

    // Verify viewer belongs to org, is purchaser, or is superadmin
    if (userId && !isSuperAdminEmail(userEmail) && tx.purchased_by !== userId) {
      const member = await prisma.organization_members.findUnique({
        where: {
          organization_id_profile_id: {
            organization_id: tx.organization_id,
            profile_id: userId
          }
        },
        select: { id: true }
      })
      if (!member) {
        return res.status(403).json({ error: 'Anda tidak memiliki akses ke transaksi ini' })
      }
    }

    const catalogItem = ADDON_CATALOG[tx.addon_type as AddonType]

    return res.status(200).json({
      id: tx.id,
      is_addon: true,
      addon_type: tx.addon_type,
      addon_name: catalogItem?.name || tx.addon_type,
      quantity: tx.quantity,
      unit_price: Number(tx.unit_price),
      plan_type: `${catalogItem?.name || tx.addon_type} (x${tx.quantity})`,
      status: tx.status === 'paid' ? 'active' : tx.status,
      raw_status: tx.status,
      amount_paid: Number(tx.amount_paid),
      original_amount: Number(tx.original_amount),
      discount_amount: Number(tx.discount_amount),
      ppn_amount: Number(tx.ppn_amount),
      payment_fee: Number(tx.payment_fee),
      voucher_code: tx.voucher_code,
      payment_url: tx.payment_url,
      kitapay_transaction_id: tx.kitapay_transaction_id,
      external_id: tx.external_id,
      starts_at: tx.created_at,
      expires_at: tx.entitlement_expires_at || tx.payment_expires_at || tx.created_at,
      applied_at: tx.applied_at,
      created_at: tx.created_at,
      organization_id: tx.organization_id,
      organization_name: tx.organization?.name || null,
      organization_slug: tx.organization?.slug || null,
      purchased_by: tx.purchaser
    })
  } catch (err: any) {
    console.error('Error fetching addon transaction:', err?.message || err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// Legacy subscription checkout (retained for backward compatibility, now requires auth)
export async function createCheckout(req: any, res: Response) {
  // If client sends addonType, seamlessly route to createAddonCheckout
  if (req.body?.addonType) {
    return createAddonCheckout(req, res)
  }

  return res.status(410).json({
    error:
      'Skema langganan KitaAtur Plus/Family lama telah digantikan oleh paket Freemium + Pay-As-You-Go Add-ons. Silakan pilih add-on dari halaman Billing Workspace.',
    code: 'LEGACY_PLAN_DEPRECATED'
  })
}
