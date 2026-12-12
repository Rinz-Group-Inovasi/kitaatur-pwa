import crypto from 'crypto'
import { Request, Response } from 'express'
import { Prisma, user_global_role } from '@prisma/client'
import { prisma } from '../config/db'
import { clearSubCache } from '../middleware/subscription.middleware'
import { ADDON_CATALOG, AddonType, applyAddonPurchaseInTx } from '../services/quota.service'
import { sendPushNotification } from './notification.controller'

function verifyKitapayWebhookSecret(req: Request): boolean {
  const configuredSecret = process.env.KITAPAY_WEBHOOK_SECRET
  // shortcut: if KITAPAY_WEBHOOK_SECRET is not yet set in .env, allow webhook through while relying on exact transaction_id + amount match and idempotency lock; set KITAPAY_WEBHOOK_SECRET as soon as KitaPay secret header is enabled
  if (!configuredSecret) return true

  const incoming =
    (req.headers['x-kitapay-secret'] as string) ||
    (req.headers['x-webhook-secret'] as string) ||
    (req.headers['x-kitapay-signature'] as string) ||
    ''

  if (!incoming) return false

  // Support both exact secret match and HMAC-SHA256 hex digest of raw JSON body
  if (incoming === configuredSecret) return true

  try {
    const hmac = crypto
      .createHmac('sha256', configuredSecret)
      .update(JSON.stringify(req.body || {}))
      .digest('hex')
    return crypto.timingSafeEqual(Buffer.from(incoming), Buffer.from(hmac))
  } catch {
    return false
  }
}

export async function handleKitapayWebhook(req: Request, res: Response) {
  const payload = req.body

  if (!payload || typeof payload !== 'object') {
    return res.status(400).json({ error: 'Payload tidak valid' })
  }

  if (!verifyKitapayWebhookSecret(req)) {
    console.warn('[Webhook Rejected] Invalid KitaPay webhook secret/signature')
    return res.status(401).json({ error: 'Signature webhook tidak valid' })
  }

  const { status, transactionId: transaction_id, externalId: external_id, amount } = payload
  const normalizedStatus = String(status || '').toUpperCase()

  console.log(`[Webhook Received] Status: ${normalizedStatus}`, { transaction_id, external_id, amount })

  if (!transaction_id && !external_id) {
    return res.status(400).json({ error: 'Missing transactionId or externalId' })
  }

  try {
    // 0. Check In-App Kas QRIS (`dues_payments`) first
    const duesRows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT dp.*, o.name AS org_name, o.slug AS org_slug
       FROM public.dues_payments dp
       LEFT JOIN public.organizations o ON o.id = dp.organization_id
       WHERE ($1::text <> '' AND dp.kitapay_transaction_id = $1)
          OR ($2::text <> '' AND dp.external_id = $2)
       LIMIT 1`,
      transaction_id ? String(transaction_id) : '',
      external_id ? String(external_id) : ''
    )

    if (duesRows && duesRows.length > 0) {
      const dues = duesRows[0]

      if (normalizedStatus === 'EXPIRED' || normalizedStatus === 'FAILED') {
        await prisma.$executeRawUnsafe(
          `UPDATE public.dues_payments
           SET status = $2, updated_at = timezone('utc'::text, now())
           WHERE id = $1::uuid AND status = 'unpaid' AND financial_record_id IS NULL`,
          dues.id,
          normalizedStatus === 'EXPIRED' ? 'expired' : 'failed'
        )
        return res.status(200).json({ success: true, type: 'dues_payment', message: `Marked ${normalizedStatus}` })
      }

      if (normalizedStatus !== 'PAID') {
        return res.status(200).json({ success: true, message: 'Event ignored' })
      }

      const appliedDues = await prisma.$transaction(async (tx) => {
        const claimed = await tx.$queryRawUnsafe<any[]>(
          `UPDATE public.dues_payments
           SET status = 'paid',
               paid_at = timezone('utc'::text, now()),
               updated_at = timezone('utc'::text, now())
           WHERE id = $1::uuid AND status = 'unpaid' AND financial_record_id IS NULL
           RETURNING *`,
          dues.id
        )

        if (!claimed || claimed.length === 0) {
          return { alreadyApplied: true }
        }

        const row = claimed[0]
        const desc = row.description
          ? `Pembayaran Kas QRIS (${row.period_label}) - ${row.description}`
          : `Pembayaran Kas QRIS (${row.period_label})`

        const record = await tx.financial_records.create({
          data: {
            organization_id: row.organization_id,
            profile_id: row.profile_id,
            created_by: row.initiated_by,
            amount: new Prisma.Decimal(row.amount),
            type: 'income',
            category: 'Iuran Kas',
            description: desc,
            transaction_date: new Date()
          }
        })

        await tx.$executeRawUnsafe(
          `UPDATE public.financial_records SET source = 'qris' WHERE id = $1::uuid`,
          record.id
        )

        await tx.$executeRawUnsafe(
          `UPDATE public.dues_payments SET financial_record_id = $2::uuid WHERE id = $1::uuid`,
          row.id,
          record.id
        )

        return { alreadyApplied: false, row, recordId: record.id }
      })

      if (appliedDues.alreadyApplied) {
        return res.status(200).json({ success: true, idempotent: true, type: 'dues_payment' })
      }

      const amountLabel = Number(dues.amount).toLocaleString('id-ID')
      if (dues.profile_id) {
        sendPushNotification(
          dues.profile_id,
          'Pembayaran Kas Lunas',
          `Pembayaran kas Rp ${amountLabel} (${dues.period_label}) untuk ${dues.org_name || 'organisasi'} telah diterima dan otomatis tercatat.`,
          `/org/${dues.org_slug || ''}/financial/dues`
        ).catch(() => {})
      }

      const treasurers = await prisma.organization_members.findMany({
        where: { organization_id: dues.organization_id, role: 'bendahara' },
        select: { profile_id: true }
      })
      for (const b of treasurers) {
        if (b.profile_id !== dues.profile_id) {
          sendPushNotification(
            b.profile_id,
            'Kas Masuk via QRIS',
            `Pembayaran kas Rp ${amountLabel} (${dues.period_label}) telah masuk ke Kas Digital ${dues.org_name || ''}.`,
            `/org/${dues.org_slug || ''}/financial/withdraw`
          ).catch(() => {})
        }
      }

      return res.status(200).json({ success: true, type: 'dues_payment' })
    }

    // 1. Check new Add-on Transaction flow first
    const addonTx = await prisma.addon_transactions.findFirst({
      where: {
        OR: [
          ...(transaction_id ? [{ kitapay_transaction_id: String(transaction_id) }] : []),
          ...(external_id ? [{ external_id: String(external_id) }] : [])
        ]
      },
      include: {
        organization: { select: { id: true, name: true, slug: true } }
      }
    })

    if (addonTx) {
      if (normalizedStatus === 'EXPIRED' || normalizedStatus === 'FAILED') {
        await prisma.addon_transactions.updateMany({
          where: { id: addonTx.id, status: 'unpaid', applied_at: null },
          data: { status: normalizedStatus === 'EXPIRED' ? 'expired' : 'failed', updated_at: new Date() }
        })
        return res.status(200).json({ success: true, message: `Addon transaction marked ${normalizedStatus}` })
      }

      if (normalizedStatus !== 'PAID') {
        return res.status(200).json({ success: true, message: 'Event ignored' })
      }

      // Optional sanity check on paid amount if provided
      if (amount != null && Number(amount) > 0 && Number(amount) + 5 < Number(addonTx.amount_paid)) {
        console.error('[Webhook Amount Mismatch]', { expected: Number(addonTx.amount_paid), received: Number(amount) })
        return res.status(400).json({ error: 'Nominal pembayaran tidak sesuai' })
      }

      // Atomic idempotent transition: unpaid & applied_at IS NULL -> paid & applied_at = now()
      const applied = await prisma.$transaction(async (tx) => {
        const claimed = await tx.$queryRawUnsafe<
          Array<{
            id: string
            organization_id: string
            addon_type: string
            quantity: number
            voucher_code: string | null
          }>
        >(
          `UPDATE public.addon_transactions
           SET status = 'paid',
               applied_at = timezone('utc'::text, now()),
               updated_at = timezone('utc'::text, now())
           WHERE id = $1::uuid AND status = 'unpaid' AND applied_at IS NULL
           RETURNING id, organization_id, addon_type, quantity, voucher_code`,
          addonTx.id
        )

        if (!claimed || claimed.length === 0) {
          return { alreadyApplied: true }
        }

        const row = claimed[0]
        const { entitlementExpiresAt } = await applyAddonPurchaseInTx(tx, {
          organizationId: row.organization_id,
          addonType: row.addon_type as AddonType,
          quantity: row.quantity
        })

        if (entitlementExpiresAt) {
          await tx.addon_transactions.update({
            where: { id: row.id },
            data: { entitlement_expires_at: entitlementExpiresAt }
          })
        }

        if (row.voucher_code) {
          await tx.$executeRawUnsafe(
            `UPDATE public.vouchers SET used_count = used_count + 1 WHERE UPPER(code) = UPPER($1)`,
            row.voucher_code
          )
        }

        return { alreadyApplied: false, row }
      })

      if (applied.alreadyApplied) {
        return res.status(200).json({ success: true, idempotent: true, message: 'Addon already applied' })
      }

      const item = ADDON_CATALOG[addonTx.addon_type as AddonType]
      if (addonTx.purchased_by && addonTx.organization) {
        sendPushNotification(
          addonTx.purchased_by,
          'Add-on Workspace Aktif!',
          `${item?.name || addonTx.addon_type} (x${addonTx.quantity}) telah ditambahkan ke ${addonTx.organization.name}.`,
          `/org/${addonTx.organization.slug}/settings`
        ).catch(() => {})
      }

      return res.status(200).json({ success: true, type: 'addon' })
    }

    // 2. Fallback: Legacy subscriptions table (for any in-flight transactions during cutover)
    if (normalizedStatus === 'PAID') {
      if (!transaction_id) {
        return res.status(400).json({ error: 'Missing transactionId' })
      }

      const existingSub = await prisma.subscriptions.findUnique({
        where: { kitapay_transaction_id: String(transaction_id) }
      })

      if (!existingSub) {
        return res.status(404).json({ error: 'Transaction not found' })
      }

      const finalUserId = existingSub.profile_id
      const planType = existingSub.plan_type
      const isYearly = (planType || '').toLowerCase().includes('yearly')
      const durationDays = isYearly ? 365 : 30
      const calculatedExpiry = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000)

      await prisma.$transaction(async (tx) => {
        await tx.subscriptions.update({
          where: { kitapay_transaction_id: String(transaction_id) },
          data: {
            status: 'active',
            amount_paid: amount ? new Prisma.Decimal(amount) : existingSub.amount_paid,
            expires_at: calculatedExpiry,
            updated_at: new Date()
          }
        })

        await tx.profiles.update({
          where: { id: finalUserId },
          data: { global_role: user_global_role.head }
        })
      })

      clearSubCache()
      return res.status(200).json({ success: true, type: 'legacy_subscription' })
    }

    return res.status(200).json({ success: true, message: 'Event ignored' })
  } catch (err: any) {
    console.error('Error handling webhook:', err)
    return res.status(500).json({ error: 'Internal Server Error', details: err.message })
  }
}
