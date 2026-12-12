'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  ArrowLeft,
  Wallet,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Send,
  Loader2,
  RefreshCw,
  ExternalLink,
  QrCode
} from 'lucide-react'
import { api } from '@/lib/api'
import { useDashboardStore } from '@/lib/dashboard-store'
import { DuesQrisPayModal } from '@/components/financial/DuesQrisPayModal'
import toast from 'react-hot-toast'

interface WithdrawChannel {
  code: 'JAGO' | 'SEABANK' | 'DANA' | 'GOPAY'
  name: string
  type: 'bank' | 'ewallet'
  placeholder: string
}

interface KasDigitalPayload {
  activation?: {
    enabled: boolean
    termsVersion: string
    latestConsent: {
      id: string
      acceptedByName: string
      acceptedRole: string
      termsVersion: string
      acceptedAt: string
    } | null
  }
  balance: {
    totalCollected: number
    settledCollected: number
    pendingSettlement: number
    pendingWithdrawals: number
    completedWithdrawals: number
    availableBalance: number
    settlementCutoff: string
  }
  rules: {
    minAmount: number
    fee: number
    payoutType: string
    settlementSchedule: string
    operatingHours: string
  }
  operatingStatus: {
    isOpen: boolean
    isWeekend: boolean
    currentWibHour: number
    reason: string | null
  }
  channels: WithdrawChannel[]
  recentPayments: Array<{
    id: string
    amount: number
    paymentFee: number
    totalPaid: number
    periodLabel: string
    status: string
    paidAt: string | null
    createdAt: string
    memberName: string
  }>
  withdrawals: Array<{
    id: string
    amount: number
    fee: number
    netAmount: number
    bankCode: string
    accountNumber: string
    accountName: string
    status: string
    kitapayRequestId: string | null
    proofUrl: string | null
    notes: string | null
    createdAt: string
    requesterName: string
  }>
}

const CHANNEL_LOGO_MAP: Record<string, string> = {
  JAGO: '/logos/jago-logo.svg',
  SEABANK: '/logos/seabank-logo.svg',
  DANA: '/logos/dana-logo.svg',
  GOPAY: '/logos/gopay-logo.svg'
}

export default function OrgKasWithdrawPage() {
  const params = useParams()
  const orgSlug = params.orgSlug as string
  const store = useDashboardStore()
  const role = store.getCurrentRole(orgSlug) || 'member'
  const isBendahara = role === 'bendahara'

  const [data, setData] = useState<KasDigitalPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [showQrisModal, setShowQrisModal] = useState(false)

  // Withdrawal form states (Bendahara only)
  const [bankCode, setBankCode] = useState<'JAGO' | 'SEABANK' | 'DANA' | 'GOPAY'>('JAGO')
  const [accountNumber, setAccountNumber] = useState('')
  const [accountName, setAccountName] = useState('')
  const [amount, setAmount] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)

  const loadSummary = async () => {
    setLoadError(null)
    try {
      const res = await api.get(`/org-financial/${orgSlug}/kas-digital`)
      setData(res.data)
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Gagal memuat data Kas Digital.'
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    if (orgSlug) loadSummary()
  }, [orgSlug])

  const selectedChannel = data?.channels.find((c) => c.code === bankCode) || {
    code: 'JAGO',
    name: 'Bank Jago',
    type: 'bank',
    placeholder: 'Nomor rekening tujuan'
  }

  const parsedAmount = Math.round(Number(amount.replace(/\D/g, '')) || 0)

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!data) return
    if (parsedAmount < data.rules.minAmount) {
      toast.error(`Minimal penarikan Rp ${data.rules.minAmount.toLocaleString('id-ID')}.`)
      return
    }
    if (parsedAmount > data.balance.availableBalance) {
      toast.error('Nominal melebihi saldo siap tarik.')
      return
    }

    setSubmitting(true)
    try {
      const res = await api.post(`/org-financial/${orgSlug}/kas-digital/withdraw`, {
        amount: parsedAmount,
        bankCode,
        accountNumber,
        accountName
      })
      toast.success(res.data?.message || 'Sip! Pengajuan tarik dana udah dikirim ke Admin KitaPay.')
      setAmount('')
      setAccountNumber('')
      setAccountName('')
      await loadSummary()
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Waduh, pengajuan tarik dana gagal. Coba lagi bentar ya.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 max-w-4xl mx-auto space-y-4" aria-busy="true">
        <p className="text-xs font-medium text-slate-500">Lagi ngambil saldo Kas Digital dan aturan KitaPay...</p>
        <div className="h-32 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        <div className="h-64 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    )
  }

  if (loadError && !data) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 max-w-4xl mx-auto">
        <div className="bg-white border border-rose-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h1 className="text-base font-bold text-slate-900">Yah, Kas Digital belum kebuka</h1>
              <p className="text-xs text-slate-600 mt-1">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              loadSummary()
            }}
            className="min-h-[44px] px-4 py-2 bg-[#0087FF] hover:bg-[#006BD1] text-white text-xs font-semibold rounded-xl"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    )
  }

  if (!data) return null

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 px-4 sm:px-6 py-4">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={`/org/${orgSlug}/financial/dues`}
              aria-label="Kembali ke Tagih Kas"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-700"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                Kas Digital & Tarik Dana
              </h1>
              <p className="text-xs text-slate-600">
                Saldo kas QRIS anggota yang siap dicairin Bendahara tanpa biaya admin.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data.activation?.enabled ? (
              <button
                type="button"
                onClick={() => setShowQrisModal(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0087FF] hover:bg-[#006BD1] text-white text-xs font-semibold rounded-xl"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>Bayar Kas QRIS</span>
              </button>
            ) : isBendahara ? (
              <Link
                href={`/org/${orgSlug}/financial/qris-activate`}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0087FF] hover:bg-[#006BD1] text-white text-xs font-semibold rounded-xl"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>Aktifkan Kas QRIS</span>
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setRefreshing(true)
                loadSummary()
              }}
              aria-label="Segarkan data kas digital"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-slate-600"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Activation Status & Consent Log Notice */}
        {data.activation && !data.activation.enabled ? (
          <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-700">
            <div>
              <p className="font-bold text-slate-900">Fitur Bayar Kas QRIS Belum Aktif</p>
              <p className="mt-0.5 text-slate-600">
                Bendahara perlu baca dan setujui syarat & ketentuan dulu sebelum anggota bisa bayar kas lewat QRIS.
              </p>
            </div>
            {isBendahara && (
              <Link
                href={`/org/${orgSlug}/financial/qris-activate`}
                className="min-h-[40px] inline-flex items-center justify-center px-4 py-2 bg-[#0087FF] hover:bg-[#006BD1] text-white font-semibold rounded-xl shrink-0"
              >
                Baca Ketentuan & Aktifkan
              </Link>
            )}
          </div>
        ) : data.activation?.latestConsent ? (
          <div className="p-3.5 bg-white border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              Kas QRIS aktif • Disetujui oleh <strong className="text-slate-900">{data.activation.latestConsent.acceptedByName}</strong> ({data.activation.latestConsent.termsVersion}) pada{' '}
              {new Date(data.activation.latestConsent.acceptedAt).toLocaleString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })}{' '}
              WIB
            </span>
            <Link
              href={`/org/${orgSlug}/financial/qris-activate`}
              className="text-[#0087FF] font-semibold hover:underline"
            >
              Lihat Ketentuan & Log
            </Link>
          </div>
        ) : null}

        {/* Saldo Summary (1 clear primary focal point: Saldo Siap Tarik) */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border-2 border-[#0087FF]/30 rounded-2xl p-5 shadow-2xs space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0087FF]">
              <Wallet className="w-4 h-4" aria-hidden="true" />
              <span>Saldo Siap Tarik</span>
            </div>
            <p className="text-2xl font-bold text-slate-900 tracking-tight">
              Rp {data.balance.availableBalance.toLocaleString('id-ID')}
            </p>
            <p className="text-[11px] text-slate-500">
              Sudah settle H+1 pukul 12.00 WIB, bebas biaya penarikan.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
              <Clock className="w-4 h-4" aria-hidden="true" />
              <span>Menunggu Settlement</span>
            </div>
            <p className="text-2xl font-bold text-slate-900 tracking-tight">
              Rp {data.balance.pendingSettlement.toLocaleString('id-ID')}
            </p>
            <p className="text-[11px] text-slate-500">
              Otomatis cair ke saldo siap tarik setiap H+1 pukul 12.00 WIB.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              <span>Total Kas QRIS Masuk</span>
            </div>
            <p className="text-2xl font-bold text-slate-900 tracking-tight">
              Rp {data.balance.totalCollected.toLocaleString('id-ID')}
            </p>
            <p className="text-[11px] text-slate-500">
              Diproses / ditarik: Rp{' '}
              {(data.balance.pendingWithdrawals + data.balance.completedWithdrawals).toLocaleString('id-ID')}
            </p>
          </div>
        </section>

        {/* Operating Hours Notice */}
        {!data.operatingStatus.isOpen && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">Lagi di Luar Jam Operasional KitaPay nih</p>
              <p className="mt-0.5">{data.operatingStatus.reason}</p>
            </div>
          </div>
        )}

        {/* Withdrawal Form (Bendahara) + KitaPay Rules */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Yuk, Tarik Dana Kas ke Rekening</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Pengajuan langsung masuk ke Panel Admin KitaPay biar segera ditransfer ke rekening tujuan.
              </p>
            </div>

            {!isBendahara ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                Cuma pengurus dengan peran <strong>Bendahara</strong> yang bisa ngajuin tarik dana Kas Digital ya.
              </div>
            ) : (
              <form onSubmit={handleSubmitWithdrawal} className="space-y-4">
                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-2">
                    Channel Penarikan Resmi KitaPay
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    {data.channels.map((ch) => {
                      const logoSrc = CHANNEL_LOGO_MAP[ch.code]
                      return (
                        <button
                          key={ch.code}
                          type="button"
                          onClick={() => setBankCode(ch.code)}
                          className={`min-h-[52px] px-3.5 py-2.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                            bankCode === ch.code
                              ? 'bg-blue-50 border-[#0087FF] text-[#0087FF] font-bold'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {logoSrc && (
                              <span className="h-7 w-11 px-1.5 rounded-lg bg-white border border-slate-200/80 flex items-center justify-center shrink-0">
                                <img
                                  src={logoSrc}
                                  alt={ch.name}
                                  className="max-h-4 max-w-full w-auto object-contain"
                                />
                              </span>
                            )}
                            <span className="text-xs truncate">{ch.name}</span>
                          </div>
                          <span className="text-[10px] uppercase text-slate-400 shrink-0">
                            {ch.type === 'bank' ? 'Bank' : 'E-Wallet'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <label htmlFor="withdraw-acc-num" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor Rekening / HP ({selectedChannel.name})
                  </label>
                  <input
                    id="withdraw-acc-num"
                    type="text"
                    inputMode="numeric"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder={selectedChannel.placeholder}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="withdraw-acc-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Pemilik Rekening (Sesuai Buku / Akun)
                  </label>
                  <input
                    id="withdraw-acc-name"
                    type="text"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="Nama lengkap pemilik rekening"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="withdraw-amount" className="text-xs font-semibold text-slate-700">
                      Nominal Penarikan (Min. Rp 10.000)
                    </label>
                    {data.balance.availableBalance >= data.rules.minAmount && (
                      <button
                        type="button"
                        onClick={() => setAmount(String(data.balance.availableBalance))}
                        className="text-xs font-semibold text-[#0087FF] hover:underline"
                      >
                        Tarik Semua
                      </button>
                    )}
                  </div>
                  <input
                    id="withdraw-amount"
                    type="number"
                    min={data.rules.minAmount}
                    max={Math.max(data.rules.minAmount, data.balance.availableBalance)}
                    step={1000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Contoh: 50000"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base font-bold text-slate-900"
                    required
                  />
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Biaya Penarikan KitaPay</span>
                    <span className="font-bold text-emerald-600">Gratis (Rp 0)</span>
                  </div>
                  <div className="flex justify-between text-slate-900 font-bold pt-1 border-t border-slate-200">
                    <span>Dana Diterima</span>
                    <span>Rp {parsedAmount.toLocaleString('id-ID')}</span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !data.operatingStatus.isOpen ||
                    data.balance.availableBalance < data.rules.minAmount ||
                    parsedAmount < data.rules.minAmount ||
                    parsedAmount > data.balance.availableBalance
                  }
                  className="w-full min-h-[44px] py-3 bg-[#0087FF] hover:bg-[#006BD1] disabled:opacity-50 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Mengirim ke Admin KitaPay...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>Ajukan Tarik Dana Sekarang</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

          {/* Aturan Resmi KitaPay */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Building2 className="w-4 h-4 text-[#0087FF]" aria-hidden="true" />
              <span>Aturan Penarikan KitaPay</span>
            </div>
            <ul className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <li>
                <strong className="text-slate-900 block">Channel Tujuan Resmi</strong>
                Hanya mendukung <strong>Bank Jago</strong>, <strong>SeaBank</strong>, <strong>DANA</strong>, dan{' '}
                <strong>GoPay</strong>.
              </li>
              <li>
                <strong className="text-slate-900 block">Biaya & Minimal Penarikan</strong>
                Minimal penarikan <strong>Rp 10.000</strong> dengan biaya penarikan <strong>Rp 0 (Gratis)</strong>.
              </li>
              <li>
                <strong className="text-slate-900 block">Jadwal Settlement Dana QRIS</strong>
                {data.rules.settlementSchedule}.
              </li>
              <li>
                <strong className="text-slate-900 block">Jam Operasional Pengajuan</strong>
                {data.rules.operatingHours}.
              </li>
            </ul>
          </aside>
        </section>

        {/* Riwayat Penarikan */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">Riwayat Penarikan Dana Bendahara</h2>
          {data.withdrawals.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-xl">
              Belum ada pengajuan penarikan dana kas digital untuk workspace ini.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.withdrawals.map((w) => (
                <div key={w.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900">
                      Rp {w.amount.toLocaleString('id-ID')} ke {w.bankCode} ({w.accountNumber})
                    </p>
                    <p className="text-slate-500">
                      a.n. {w.accountName} • diajukan oleh {w.requesterName} pada{' '}
                      {new Date(w.createdAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </p>
                    {w.notes && <p className="text-rose-600">{w.notes}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {w.proofUrl && (
                      <a
                        href={w.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
                      >
                        Bukti <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-full font-bold text-[10px] uppercase ${
                        w.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : w.status === 'REJECTED' || w.status === 'FAILED'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {w.status === 'APPROVED'
                        ? 'Berhasil'
                        : w.status === 'REJECTED'
                          ? 'Ditolak'
                          : 'Menunggu Admin KitaPay'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Riwayat Pembayaran Kas QRIS */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">Riwayat Pembayaran Kas QRIS Masuk</h2>
          {data.recentPayments.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-xl">
              Belum ada pembayaran kas melalui QRIS KitaPay. Klik tombol &ldquo;Bayar Kas QRIS&rdquo; di atas untuk memulai.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentPayments.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">
                      {p.memberName} ({p.periodLabel})
                    </p>
                    <p className="text-slate-500 text-[11px]">
                      {new Date(p.createdAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-slate-900">Rp {p.amount.toLocaleString('id-ID')}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        p.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-700'
                          : p.status === 'unpaid'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {p.status === 'paid' ? 'Lunas' : p.status === 'unpaid' ? 'Menunggu' : p.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <DuesQrisPayModal
        isOpen={showQrisModal}
        onClose={() => setShowQrisModal(false)}
        orgSlug={orgSlug}
        onPaidSuccess={() => loadSummary()}
      />
    </div>
  )
}

