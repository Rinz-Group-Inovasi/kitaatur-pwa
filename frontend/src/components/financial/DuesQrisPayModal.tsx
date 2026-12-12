'use client'
import { useEffect, useState } from 'react'
import { QrCode, X, CheckCircle2, Clock, Loader2, AlertCircle } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { api } from '@/lib/api'
import toast from 'react-hot-toast'

interface DuesQrisPayModalProps {
  isOpen: boolean
  onClose: () => void
  orgSlug: string
  defaultAmount?: number
  presets?: number[]
  defaultPeriod?: string
  memberProfileId?: string
  memberName?: string
  onPaidSuccess?: () => void
}

function calcKitapayFee(amount: number): number {
  if (amount <= 0) return 0
  return amount <= 100000 ? 1500 : Math.ceil(amount / 0.985) - amount
}

export function DuesQrisPayModal({
  isOpen,
  onClose,
  orgSlug,
  defaultAmount = 0,
  presets = [10000, 20000, 50000],
  defaultPeriod,
  memberProfileId,
  memberName,
  onPaidSuccess
}: DuesQrisPayModalProps) {
  const [amount, setAmount] = useState<number>(defaultAmount || presets[0] || 10000)
  const [periodLabel, setPeriodLabel] = useState<string>(
    defaultPeriod || new Date().toLocaleString('id-ID', { month: 'long', year: 'numeric' })
  )
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [payment, setPayment] = useState<{
    id: string
    qrisString: string
    amount: number
    paymentFee: number
    totalPaid: number
    status: 'unpaid' | 'paid' | 'expired' | 'failed'
    expiresAt: string
  } | null>(null)

  useEffect(() => {
    if (isOpen) {
      setAmount(defaultAmount > 0 ? defaultAmount : presets[0] || 10000)
      setPeriodLabel(defaultPeriod || new Date().toLocaleString('id-ID', { month: 'long', year: 'numeric' }))
      setDescription('')
      setErrorMsg(null)
      setPayment(null)
    }
  }, [isOpen, defaultAmount, defaultPeriod])

  // Escape key closes modal (Antislop R-32)
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  // Poll payment status every 3.5s while unpaid
  useEffect(() => {
    if (!isOpen || !payment || payment.status !== 'unpaid') return
    const timer = setInterval(async () => {
      try {
        const res = await api.get(`/org-financial/${orgSlug}/dues/qris/${payment.id}`)
        if (res.data?.status && res.data.status !== 'unpaid') {
          setPayment((prev) => (prev ? { ...prev, status: res.data.status } : prev))
          if (res.data.status === 'paid') {
            toast.success('Pembayaran kas QRIS berhasil dan otomatis tercatat!')
            onPaidSuccess?.()
          }
        }
      } catch {
        // Ignore transient polling failures
      }
    }, 3500)
    return () => clearInterval(timer)
  }, [isOpen, payment?.id, payment?.status, orgSlug, onPaidSuccess])

  if (!isOpen) return null

  const fee = calcKitapayFee(amount)
  const totalPayable = amount + fee

  const handleGenerateQris = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!amount || amount < 1000) {
      setErrorMsg('Minimal bayar kas pakai QRIS Rp 1.000 ya.')
      return
    }
    setSubmitting(true)
    setErrorMsg(null)
    try {
      const res = await api.post(`/org-financial/${orgSlug}/dues/qris`, {
        amount,
        periodLabel: periodLabel.trim() || 'Iuran Kas',
        description: description.trim() || undefined,
        memberProfileId
      })
      setPayment({
        id: res.data.id,
        qrisString: res.data.qrisString,
        amount: res.data.amount,
        paymentFee: res.data.paymentFee,
        totalPaid: res.data.totalPaid,
        status: 'unpaid',
        expiresAt: res.data.expiresAt
      })
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Waduh, QRIS belum bisa dibuat. Coba lagi bentar ya.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dues-qris-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="dues-qris-modal-title" className="text-lg font-bold text-slate-900">
              Bayar Kas via QRIS
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {memberName ? `Bayar kas buat ${memberName}` : 'Tinggal scan via KitaPay, langsung kecatat otomatis di buku kas.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal pembayaran kas"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {!payment ? (
          <form onSubmit={handleGenerateQris} className="space-y-4">
            <div>
              <label htmlFor="dues-qris-amount" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nominal Kas Masuk (Rp)
              </label>
              <input
                id="dues-qris-amount"
                type="number"
                min={1000}
                max={10000000}
                step={500}
                value={amount || ''}
                onChange={(e) => setAmount(Math.max(0, Math.round(Number(e.target.value))))}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-base font-bold text-slate-900"
                required
              />
              {presets.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {presets.slice(0, 4).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setAmount(p)}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        amount === p
                          ? 'bg-blue-50 border-[#0087FF] text-[#0087FF]'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Rp {p.toLocaleString('id-ID')}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="dues-qris-period" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Periode / Keterangan Bulan
              </label>
              <input
                id="dues-qris-period"
                type="text"
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                placeholder="Contoh: Desember 2026"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900"
                required
              />
            </div>

            <div>
              <label htmlFor="dues-qris-desc" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Catatan Tambahan (Opsional)
              </label>
              <input
                id="dues-qris-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Misal: Pelunasan kas 2 bulan"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900"
              />
            </div>

            {/* Rincian Biaya */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Masuk ke Kas Organisasi (100% utuh)</span>
                <span className="font-semibold text-slate-900">Rp {amount.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Biaya Pemrosesan KitaPay</span>
                <span className="font-semibold text-slate-900">Rp {fee.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Total Bayar QRIS</span>
                <span className="text-[#0087FF]">Rp {totalPayable.toLocaleString('id-ID')}</span>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || amount < 1000}
              className="w-full min-h-[44px] py-3 bg-[#0087FF] hover:bg-[#006BD1] disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Lagi bikin QRIS...</span>
                </>
              ) : (
                <>
                  <QrCode className="w-4 h-4" aria-hidden="true" />
                  <span>Lanjut Scan QRIS</span>
                </>
              )}
            </button>
          </form>
        ) : payment.status === 'paid' ? (
          <div className="py-4 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Mantap, Kas Sudah Lunas!</h3>
              <p className="text-xs text-slate-600 mt-1">
                Rp {payment.amount.toLocaleString('id-ID')} ({periodLabel}) udah langsung kecatat di buku kas organisasi.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] py-3 bg-[#0087FF] hover:bg-[#006BD1] text-white font-semibold text-sm rounded-xl"
            >
              Sip, Beres
            </button>
          </div>
        ) : (
          <div className="space-y-4 text-center">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Yuk scan QRIS di bawah ini</span>
            </div>

            <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 inline-flex items-center justify-center mx-auto">
              <QRCodeSVG value={payment.qrisString} size={220} level="M" />
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs space-y-1.5 text-left">
              <div className="flex justify-between text-slate-600">
                <span>Kas Bersih</span>
                <span className="font-semibold text-slate-900">Rp {payment.amount.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Biaya Pemrosesan KitaPay</span>
                <span className="font-semibold text-slate-900">Rp {payment.paymentFee.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Total Scan</span>
                <span className="text-[#0087FF]">Rp {payment.totalPaid.toLocaleString('id-ID')}</span>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Scan pakai BCA, BRI, Mandiri, Jago, SeaBank, GoPay, OVO, atau DANA. Begitu beres bayar, status langsung berubah otomatis.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

