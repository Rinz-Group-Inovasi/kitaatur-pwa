import { Response } from 'express'
import { prisma } from '../config/db'
import { OrganizationRequest } from '../middleware/role.middleware'
import { sendPushNotification } from './notification.controller'

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

export const KITAPAY_WITHDRAW_CHANNELS = [
  { code: 'JAGO', name: 'Bank Jago', type: 'bank', placeholder: 'Nomor rekening Bank Jago' },
  { code: 'SEABANK', name: 'SeaBank', type: 'bank', placeholder: 'Nomor rekening SeaBank' },
  { code: 'DANA', name: 'DANA', type: 'ewallet', placeholder: 'Nomor HP terdaftar DANA (08...)' },
  { code: 'GOPAY', name: 'GoPay', type: 'ewallet', placeholder: 'Nomor HP terdaftar GoPay (08...)' }
] as const

const ALLOWED_BANK_CODES = new Set<string>(KITAPAY_WITHDRAW_CHANNELS.map((c) => c.code))

export const KITAPAY_WITHDRAW_RULES = {
  minAmount: 10000,
  fee: 0,
  payoutType: 'INSTANT_PAID',
  settlementSchedule: 'H+1 pukul 12.00 WIB (otomatis setiap hari)',
  operatingHours: 'Senin - Jumat, pukul 09.00 - 20.00 WIB'
} as const

export const CURRENT_KAS_QRIS_TERMS_VERSION = 'v1.0-2026-12-11'

async function getKasQrisActivationState(db: typeof prisma | any, organizationId: string) {
  const [orgRows, logRows] = await Promise.all([
    db.$queryRawUnsafe(
      `SELECT COALESCE(kas_qris_enabled, false) AS kas_qris_enabled
       FROM public.organizations
       WHERE id = $1::uuid`,
      organizationId
    ),
    db.$queryRawUnsafe(
      `SELECT l.id, l.accepted_role, l.terms_version, l.accepted_at,
              p.full_name AS accepted_by_name, p.email AS accepted_by_email
       FROM public.org_kas_qris_consent_logs l
       LEFT JOIN public.profiles p ON p.id = l.accepted_by
       WHERE l.organization_id = $1::uuid
       ORDER BY l.accepted_at DESC
       LIMIT 10`,
      organizationId
    )
  ])

  const enabled = Boolean(orgRows[0]?.kas_qris_enabled)
  const logs = (logRows || []).map((r: any) => ({
    id: r.id,
    acceptedByName: r.accepted_by_name || r.accepted_by_email || 'Bendahara',
    acceptedRole: r.accepted_role,
    termsVersion: r.terms_version,
    acceptedAt: r.accepted_at
  }))

  return {
    enabled,
    termsVersion: CURRENT_KAS_QRIS_TERMS_VERSION,
    latestConsent: logs[0] || null,
    consentLogs: logs
  }
}

/**
 * Matches KitaPay's exact live settlement cutoff (H+1 at 12:00 WIB).
 */
export function getLiveSettlementCutoff(now: Date = new Date()): Date {
  const wibDate = new Date(now.getTime() + WIB_OFFSET_MS)
  const wibYear = wibDate.getUTCFullYear()
  const wibMonth = wibDate.getUTCMonth()
  const wibDay = wibDate.getUTCDate()

  const todayStartWibInUtcMs = Date.UTC(wibYear, wibMonth, wibDay, 0, 0, 0, 0) - WIB_OFFSET_MS
  const todayNoonWibInUtcMs = todayStartWibInUtcMs + 12 * 60 * 60 * 1000
  const daysBack = now.getTime() > todayNoonWibInUtcMs ? 0 : 1

  return new Date(todayStartWibInUtcMs - daysBack * DAY_MS)
}

/**
 * Matches KitaPay's exact withdrawal operating hours (Mon-Fri, 09:00-20:00 WIB).
 */
export function getKitapayOperatingStatus(now: Date = new Date()): {
  isOpen: boolean
  isWeekend: boolean
  currentWibHour: number
  reason: string | null
} {
  const wibDate = new Date(now.getTime() + WIB_OFFSET_MS)
  const day = wibDate.getUTCDay() // 0=Sun .. 6=Sat
  const hour = wibDate.getUTCHours()
  const isWeekend = day === 0 || day === 6

  if (isWeekend) {
    return {
      isOpen: false,
      isWeekend: true,
      currentWibHour: hour,
      reason: 'Penarikan dana KitaPay hanya dibuka pada hari kerja (Senin - Jumat).'
    }
  }
  if (hour < 9 || hour >= 20) {
    return {
      isOpen: false,
      isWeekend: false,
      currentWibHour: hour,
      reason: 'Penarikan dana KitaPay hanya dibuka pukul 09.00 - 20.00 WIB.'
    }
  }
  return { isOpen: true, isWeekend: false, currentWibHour: hour, reason: null }
}

export function calculateKitapayQrisFee(amount: number): number {
  if (amount <= 0) return 0
  return amount <= 100000 ? 1500 : Math.ceil(amount / 0.985) - amount
}

async function computeOrgDigitalKasBalance(db: typeof prisma | any, organizationId: string, now = new Date()) {
  const cutoff = getLiveSettlementCutoff(now)

  const [duesRows, withdrawRows] = await Promise.all([
    db.$queryRawUnsafe(
      `SELECT
         COALESCE(SUM(amount), 0)::numeric AS total_collected,
         COALESCE(SUM(amount) FILTER (WHERE paid_at IS NOT NULL AND paid_at < $2::timestamptz), 0)::numeric AS settled_collected
       FROM public.dues_payments
       WHERE organization_id = $1::uuid AND status = 'paid'`,
      organizationId,
      cutoff
    ),
    db.$queryRawUnsafe(
      `SELECT
         COALESCE(SUM(amount) FILTER (WHERE status = 'PENDING'), 0)::numeric AS pending_withdrawals,
         COALESCE(SUM(amount) FILTER (WHERE status = 'APPROVED'), 0)::numeric AS completed_withdrawals
       FROM public.org_withdrawals
       WHERE organization_id = $1::uuid`,
      organizationId
    )
  ])

  const totalCollected = Number(duesRows[0]?.total_collected || 0)
  const settledCollected = Number(duesRows[0]?.settled_collected || 0)
  const pendingSettlement = Math.max(0, totalCollected - settledCollected)
  const pendingWithdrawals = Number(withdrawRows[0]?.pending_withdrawals || 0)
  const completedWithdrawals = Number(withdrawRows[0]?.completed_withdrawals || 0)
  const availableBalance = Math.max(0, settledCollected - pendingWithdrawals - completedWithdrawals)

  return {
    totalCollected,
    settledCollected,
    pendingSettlement,
    pendingWithdrawals,
    completedWithdrawals,
    availableBalance,
    settlementCutoff: cutoff.toISOString()
  }
}

/**
 * 1. Anggota / Bendahara membuat QRIS pembayaran tagihan kas in-app via KitaPay
 */
export async function createDuesQrisPayment(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  const userId = req.user?.id
  const userEmail = req.user?.email
  const role = req.orgMember?.role

  if (!orgId || !userId) {
    return res.status(403).json({ error: 'Akses organisasi ditolak' })
  }

  const { amount, periodLabel, description, memberProfileId } = req.body || {}
  const numAmount = Math.round(Number(amount))

  if (!Number.isFinite(numAmount) || numAmount < 1000 || numAmount > 10_000_000) {
    return res.status(400).json({ error: 'Nominal pembayaran kas harus antara Rp 1.000 sampai Rp 10.000.000' })
  }

  // Only Bendahara/Head/Vice Head can generate QRIS on behalf of another member
  const canPayForOther = role === 'bendahara' || role === 'head' || role === 'vice_head'
  const targetProfileId =
    memberProfileId && canPayForOther && /^[0-9a-f-]{36}$/i.test(String(memberProfileId))
      ? String(memberProfileId)
      : userId

  const merchantId = process.env.KITAPAY_MERCHANT_ID
  const apiKey = process.env.KITAPAY_API_KEY
  const targetWebhookUrl =
    process.env.KITAPAY_WEBHOOK_URL ||
    'https://kitaatur-sept-production.up.railway.app/api/webhooks/kitapay'

  if (!merchantId || !apiKey) {
    return res.status(500).json({ error: 'Payment gateway KitaPay belum dikonfigurasi' })
  }

  try {
    const activation = await getKasQrisActivationState(prisma, orgId)
    if (!activation.enabled) {
      return res.status(403).json({
        error: 'Fitur bayar kas pakai QRIS belum diaktifkan oleh Bendahara organisasi ini.'
      })
    }

    const [profile, org] = await Promise.all([
      prisma.profiles.findUnique({ where: { id: targetProfileId }, select: { id: true, email: true, full_name: true } }),
      prisma.organizations.findUnique({ where: { id: orgId }, select: { id: true, name: true, slug: true } })
    ])

    if (!profile || !org) {
      return res.status(404).json({ error: 'Data anggota atau organisasi tidak ditemukan' })
    }

    const cleanPeriod = String(periodLabel || 'Iuran Kas').trim().slice(0, 100) || 'Iuran Kas'
    const cleanDesc = description ? String(description).trim().slice(0, 300) : null
    const shortOrg = org.id.replace(/-/g, '').slice(0, 8)
    const externalId = `dues_${shortOrg}_${Date.now()}`

    const baseUrl = process.env.KITAPAY_API_URL || 'http://localhost:4000'
    const kpRes = await fetch(`${baseUrl}/api/payments/create`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        merchantId,
        amount: numAmount,
        chargeFeeToCustomer: true,
        externalId,
        targetWebhookUrl,
        customerEmail: profile.email || userEmail || 'member@kitaatur.com',
        customerWhatsapp: '081234567890',
        paymentMethod: 'qris'
      })
    })

    const kpData: any = await kpRes.json()
    if (!kpRes.ok || !kpData.success || !kpData.transactionId) {
      console.error('[Kas QRIS] KitaPay error:', kpData)
      return res.status(502).json({ error: kpData?.error || 'Gagal membuat QRIS dari KitaPay' })
    }

    const expectedFee = calculateKitapayQrisFee(numAmount)
    const totalPaid = Number(kpData.amount || numAmount + expectedFee)
    const paymentFee = Math.max(0, totalPaid - numAmount)
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000)

    const inserted = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `INSERT INTO public.dues_payments (
         organization_id, profile_id, initiated_by,
         amount, payment_fee, total_paid,
         period_label, description, status,
         kitapay_transaction_id, external_id, payment_url, payment_expires_at
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, 'unpaid', $9, $10, $11, $12::timestamptz)
       RETURNING id`,
      orgId,
      targetProfileId,
      userId,
      numAmount,
      paymentFee,
      totalPaid,
      cleanPeriod,
      cleanDesc,
      String(kpData.transactionId),
      externalId,
      kpData.qrisString || '',
      expiresAt
    )

    return res.status(201).json({
      success: true,
      id: inserted[0]?.id,
      transactionId: kpData.transactionId,
      externalId,
      qrisString: kpData.qrisString || '',
      amount: numAmount,
      paymentFee,
      totalPaid,
      periodLabel: cleanPeriod,
      memberName: profile.full_name || profile.email,
      organizationName: org.name,
      expiresAt: expiresAt.toISOString()
    })
  } catch (err: any) {
    console.error('Error creating dues QRIS payment:', err)
    return res.status(500).json({ error: err?.message || 'Gagal membuat pembayaran kas QRIS' })
  }
}

/**
 * 2. Polling status pembayaran QRIS kas in-app
 */
export async function getDuesQrisPaymentStatus(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  const { paymentId } = req.params
  if (!orgId || !paymentId) return res.status(400).json({ error: 'Parameter tidak valid' })

  try {
    const isUuid = /^[0-9a-f-]{36}$/i.test(paymentId)
    const rows = await prisma.$queryRawUnsafe<any[]>(
      isUuid
        ? `SELECT dp.*, p.full_name AS member_name, p.email AS member_email
           FROM public.dues_payments dp
           LEFT JOIN public.profiles p ON p.id = dp.profile_id
           WHERE dp.organization_id = $1::uuid AND (dp.id = $2::uuid OR dp.kitapay_transaction_id = $2)
           LIMIT 1`
        : `SELECT dp.*, p.full_name AS member_name, p.email AS member_email
           FROM public.dues_payments dp
           LEFT JOIN public.profiles p ON p.id = dp.profile_id
           WHERE dp.organization_id = $1::uuid AND (dp.kitapay_transaction_id = $2 OR dp.external_id = $2)
           LIMIT 1`,
      orgId,
      paymentId
    )

    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'Data pembayaran kas tidak ditemukan' })
    }

    const row = rows[0]
    return res.status(200).json({
      id: row.id,
      status: row.status,
      amount: Number(row.amount),
      paymentFee: Number(row.payment_fee),
      totalPaid: Number(row.total_paid),
      periodLabel: row.period_label,
      qrisString: row.payment_url,
      transactionId: row.kitapay_transaction_id,
      financialRecordId: row.financial_record_id,
      paidAt: row.paid_at,
      expiresAt: row.payment_expires_at,
      memberName: row.member_name || row.member_email
    })
  } catch (err) {
    console.error('Error fetching dues QRIS status:', err)
    return res.status(500).json({ error: 'Gagal memuat status pembayaran kas' })
  }
}

/**
 * 3. Ringkasan Saldo Kas Digital, Aturan KitaPay, Channel Penarikan, & Riwayat
 */
export async function getKasDigitalSummary(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  if (!orgId) return res.status(403).json({ error: 'Akses organisasi ditolak' })

  try {
    const now = new Date()
    const [activation, balance, recentPayments, withdrawals] = await Promise.all([
      getKasQrisActivationState(prisma, orgId),
      computeOrgDigitalKasBalance(prisma, orgId, now),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT dp.id, dp.amount, dp.payment_fee, dp.total_paid, dp.period_label, dp.status, dp.paid_at, dp.created_at,
                p.full_name AS member_name, p.email AS member_email
         FROM public.dues_payments dp
         LEFT JOIN public.profiles p ON p.id = dp.profile_id
         WHERE dp.organization_id = $1::uuid
         ORDER BY dp.created_at DESC
         LIMIT 30`,
        orgId
      ),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT w.id, w.amount, w.fee, w.net_amount, w.bank_code, w.account_number, w.account_name,
                w.status, w.kitapay_request_id, w.proof_url, w.notes, w.created_at, w.updated_at,
                p.full_name AS requester_name, p.email AS requester_email
         FROM public.org_withdrawals w
         LEFT JOIN public.profiles p ON p.id = w.requested_by
         WHERE w.organization_id = $1::uuid
         ORDER BY w.created_at DESC
         LIMIT 30`,
        orgId
      )
    ])

    return res.status(200).json({
      activation,
      balance,
      rules: KITAPAY_WITHDRAW_RULES,
      operatingStatus: getKitapayOperatingStatus(now),
      channels: KITAPAY_WITHDRAW_CHANNELS,
      recentPayments: recentPayments.map((r) => ({
        id: r.id,
        amount: Number(r.amount),
        paymentFee: Number(r.payment_fee),
        totalPaid: Number(r.total_paid),
        periodLabel: r.period_label,
        status: r.status,
        paidAt: r.paid_at,
        createdAt: r.created_at,
        memberName: r.member_name || r.member_email || 'Anggota'
      })),
      withdrawals: withdrawals.map((w) => ({
        id: w.id,
        amount: Number(w.amount),
        fee: Number(w.fee),
        netAmount: Number(w.net_amount),
        bankCode: w.bank_code,
        accountNumber: w.account_number,
        accountName: w.account_name,
        status: w.status,
        kitapayRequestId: w.kitapay_request_id,
        proofUrl: w.proof_url,
        notes: w.notes,
        createdAt: w.created_at,
        updatedAt: w.updated_at,
        requesterName: w.requester_name || w.requester_email || 'Bendahara'
      }))
    })
  } catch (err) {
    console.error('Error loading Kas Digital summary:', err)
    return res.status(500).json({ error: 'Gagal memuat data Kas Digital' })
  }
}

/**
 * 3b. Bendahara menyetujui syarat & ketentuan untuk mengaktifkan fitur Bayar Kas QRIS + mencatat log persetujuan
 */
export async function activateKasQris(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  const userId = req.user?.id
  const role = req.orgMember?.role

  if (!orgId || !userId) {
    return res.status(403).json({ error: 'Akses organisasi ditolak' })
  }
  if (role !== 'bendahara') {
    return res.status(403).json({ error: 'Hanya Bendahara yang bisa mengaktifkan fitur Bayar Kas QRIS.' })
  }

  const { acceptedTerms, termsVersion } = req.body || {}
  if (acceptedTerms !== true) {
    return res.status(400).json({ error: 'Kamu harus menyetujui syarat & ketentuan terlebih dahulu.' })
  }

  const version =
    typeof termsVersion === 'string' && termsVersion.trim()
      ? termsVersion.trim().slice(0, 50)
      : CURRENT_KAS_QRIS_TERMS_VERSION

  const forwarded = req.headers['x-forwarded-for']
  const ipAddress = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || null
  const userAgent =
    typeof req.headers['user-agent'] === 'string'
      ? req.headers['user-agent'].slice(0, 300)
      : null

  const termsSnapshot = {
    version,
    qrisTier1: 'Rp 1 - Rp 100.000 = Rp 1.500 flat (ditanggung pembayar)',
    qrisTier2: '> Rp 100.000 = 1,5% (ditanggung pembayar)',
    settlement: KITAPAY_WITHDRAW_RULES.settlementSchedule,
    minWithdraw: KITAPAY_WITHDRAW_RULES.minAmount,
    withdrawFee: KITAPAY_WITHDRAW_RULES.fee,
    operatingHours: KITAPAY_WITHDRAW_RULES.operatingHours,
    channels: KITAPAY_WITHDRAW_CHANNELS.map((c) => c.code)
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `UPDATE public.organizations
         SET kas_qris_enabled = true
         WHERE id = $1::uuid`,
        orgId
      )

      const inserted = await tx.$queryRawUnsafe<any[]>(
        `INSERT INTO public.org_kas_qris_consent_logs (
           organization_id, accepted_by, accepted_role, terms_version, terms_summary, ip_address, user_agent
         ) VALUES ($1::uuid, $2::uuid, $3, $4, $5::jsonb, $6, $7)
         RETURNING id, accepted_role, terms_version, accepted_at`,
        orgId,
        userId,
        role,
        version,
        JSON.stringify(termsSnapshot),
        ipAddress,
        userAgent
      )

      return inserted[0]
    })

    const state = await getKasQrisActivationState(prisma, orgId)
    return res.status(200).json({
      success: true,
      message: 'Fitur Bayar Kas QRIS berhasil diaktifkan!',
      activation: state,
      log: result
    })
  } catch (err: any) {
    console.error('Error activating Kas QRIS:', err)
    return res.status(500).json({ error: err?.message || 'Gagal mengaktifkan fitur Bayar Kas QRIS' })
  }
}

/**
 * 3c. Bendahara menonaktifkan fitur Bayar Kas QRIS + mencatat log penonaktifan
 */
export async function deactivateKasQris(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  const userId = req.user?.id
  const role = req.orgMember?.role

  if (!orgId || !userId) {
    return res.status(403).json({ error: 'Akses organisasi ditolak' })
  }
  if (role !== 'bendahara') {
    return res.status(403).json({ error: 'Hanya Bendahara yang bisa menonaktifkan fitur Bayar Kas QRIS.' })
  }

  const forwarded = req.headers['x-forwarded-for']
  const ipAddress = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || null
  const userAgent =
    typeof req.headers['user-agent'] === 'string'
      ? req.headers['user-agent'].slice(0, 300)
      : null

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `UPDATE public.organizations
         SET kas_qris_enabled = false
         WHERE id = $1::uuid`,
        orgId
      )

      const inserted = await tx.$queryRawUnsafe<any[]>(
        `INSERT INTO public.org_kas_qris_consent_logs (
           organization_id, accepted_by, accepted_role, terms_version, terms_summary, ip_address, user_agent
         ) VALUES ($1::uuid, $2::uuid, $3, 'DEACTIVATED', $4::jsonb, $5, $6)
         RETURNING id, accepted_role, terms_version, accepted_at`,
        orgId,
        userId,
        role,
        JSON.stringify({ action: 'DEACTIVATED' }),
        ipAddress,
        userAgent
      )

      return inserted[0]
    })

    const state = await getKasQrisActivationState(prisma, orgId)
    return res.status(200).json({
      success: true,
      message: 'Fitur Bayar Kas QRIS berhasil dinonaktifkan.',
      activation: state,
      log: result
    })
  } catch (err: any) {
    console.error('Error deactivating Kas QRIS:', err)
    return res.status(500).json({ error: err?.message || 'Gagal menonaktifkan fitur Bayar Kas QRIS' })
  }
}

/**
 * 4. Bendahara mengajukan penarikan dana kas digital -> langsung masuk Panel Admin KitaPay (`POST /api/payouts/request`)
 */
export async function requestOrgWithdrawal(req: OrganizationRequest, res: Response) {
  const orgId = req.orgMember?.organizationId
  const userId = req.user?.id
  const role = req.orgMember?.role

  if (!orgId || !userId) return res.status(403).json({ error: 'Akses ditolak' })
  if (role !== 'bendahara' && role !== 'head') {
    return res.status(403).json({ error: 'Hanya Bendahara yang dapat mengajukan penarikan dana kas.' })
  }

  const { amount, bankCode, accountNumber, accountName } = req.body || {}
  const numAmount = Math.round(Number(amount))
  const cleanBank = String(bankCode || '').trim().toUpperCase()
  const cleanAccNum = String(accountNumber || '').replace(/[^0-9]/g, '').trim()
  const cleanAccName = String(accountName || '').trim().slice(0, 150)

  if (!Number.isFinite(numAmount) || numAmount < KITAPAY_WITHDRAW_RULES.minAmount) {
    return res.status(400).json({ error: 'Minimal penarikan dana adalah Rp 10.000 sesuai aturan KitaPay.' })
  }

  if (!ALLOWED_BANK_CODES.has(cleanBank)) {
    return res.status(400).json({
      error: 'Channel penarikan KitaPay hanya mendukung Bank Jago, SeaBank, DANA, atau GoPay.'
    })
  }

  if (!cleanAccNum || cleanAccNum.length < 6 || cleanAccNum.length > 30) {
    return res.status(400).json({ error: 'Nomor rekening / nomor HP tujuan tidak valid.' })
  }

  if (!cleanAccName || cleanAccName.length < 2) {
    return res.status(400).json({ error: 'Nama pemilik rekening wajib diisi.' })
  }

  // Enforce KitaPay operating hours (Mon-Fri, 09:00-20:00 WIB)
  const opStatus = getKitapayOperatingStatus()
  if (!opStatus.isOpen) {
    return res.status(400).json({ error: opStatus.reason })
  }

  const apiKey = process.env.KITAPAY_API_KEY
  if (!apiKey) {
    return res.status(500).json({ error: 'KITAPAY_API_KEY belum dikonfigurasi pada server.' })
  }

  try {
    const createdWithdrawal = await prisma.$transaction(async (tx) => {
      // Lock organization row to serialize concurrent withdrawal requests (anti-TOCTOU)
      await tx.$queryRawUnsafe(`SELECT id FROM public.organizations WHERE id = $1::uuid FOR UPDATE`, orgId)

      const balance = await computeOrgDigitalKasBalance(tx, orgId)
      if (numAmount > balance.availableBalance) {
        const err: any = new Error(
          `Saldo siap tarik tidak mencukupi. Saldo tersedia: Rp ${balance.availableBalance.toLocaleString('id-ID')} (Menunggu settlement H+1 12.00 WIB: Rp ${balance.pendingSettlement.toLocaleString('id-ID')}).`
        )
        err.statusCode = 400
        throw err
      }

      const org = await tx.organizations.findUnique({
        where: { id: orgId },
        select: { name: true, slug: true }
      })

      // Forward withdrawal request directly to KitaPay Admin Panel (`POST /api/payouts/request`)
      const baseUrl = process.env.KITAPAY_API_URL || 'http://localhost:4000'
      const kpRes = await fetch(`${baseUrl}/api/payouts/request`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          amount: numAmount,
          payoutType: KITAPAY_WITHDRAW_RULES.payoutType,
          bankCode: cleanBank,
          accountNumber: cleanAccNum,
          accountName: `[${org?.name || 'KitaAtur'}] ${cleanAccName}`.slice(0, 150)
        })
      })

      const kpData: any = await kpRes.json().catch(() => ({}))
      if (!kpRes.ok || !kpData.success) {
        console.error('[Kas Withdraw] KitaPay payout error:', kpRes.status, kpData)
        const err: any = new Error(kpData?.error || 'Pengajuan penarikan ditolak oleh KitaPay.')
        err.statusCode = kpRes.status >= 400 && kpRes.status < 500 ? kpRes.status : 502
        throw err
      }

      const kitapayRequestId = kpData.request?.id ? String(kpData.request.id) : null
      const fee = KITAPAY_WITHDRAW_RULES.fee
      const netAmount = numAmount - fee

      const rows = await tx.$queryRawUnsafe<any[]>(
        `INSERT INTO public.org_withdrawals (
           organization_id, requested_by, amount, fee, net_amount,
           bank_code, account_number, account_name, payout_type, status, kitapay_request_id
         ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, 'INSTANT_PAID', 'PENDING', $9)
         RETURNING *`,
        orgId,
        userId,
        numAmount,
        fee,
        netAmount,
        cleanBank,
        cleanAccNum,
        cleanAccName,
        kitapayRequestId
      )

      return { withdrawal: rows[0], org }
    })

    // Notify Head of org that Bendahara submitted a withdrawal request
    const heads = await prisma.organization_members.findMany({
      where: { organization_id: orgId, role: { in: ['head', 'bendahara'] } },
      select: { profile_id: true }
    })
    for (const h of heads) {
      sendPushNotification(
        h.profile_id,
        'Pengajuan Tarik Dana Kas',
        `Penarikan Rp ${numAmount.toLocaleString('id-ID')} ke ${cleanBank} (${cleanAccNum}) telah dikirim ke Admin KitaPay.`,
        `/org/${createdWithdrawal.org?.slug || ''}/financial/withdraw`
      ).catch(() => {})
    }

    return res.status(201).json({
      success: true,
      message: 'Permintaan penarikan dana berhasil dikirim ke Panel Admin KitaPay.',
      withdrawal: {
        id: createdWithdrawal.withdrawal.id,
        amount: Number(createdWithdrawal.withdrawal.amount),
        fee: Number(createdWithdrawal.withdrawal.fee),
        netAmount: Number(createdWithdrawal.withdrawal.net_amount),
        bankCode: createdWithdrawal.withdrawal.bank_code,
        accountNumber: createdWithdrawal.withdrawal.account_number,
        accountName: createdWithdrawal.withdrawal.account_name,
        status: createdWithdrawal.withdrawal.status,
        kitapayRequestId: createdWithdrawal.withdrawal.kitapay_request_id,
        createdAt: createdWithdrawal.withdrawal.created_at
      }
    })
  } catch (err: any) {
    const code = err?.statusCode || 500
    if (code < 500) {
      return res.status(code).json({ error: err.message })
    }
    console.error('Error requesting org withdrawal:', err)
    return res.status(500).json({ error: err?.message || 'Gagal mengajukan penarikan dana' })
  }
}

