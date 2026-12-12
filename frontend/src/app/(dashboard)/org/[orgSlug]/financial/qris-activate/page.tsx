'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  ShieldCheck,
  QrCode,
  Clock,
  AlertTriangle,
  Loader2
} from 'lucide-react'
import { api } from '@/lib/api'
import { useDashboardStore } from '@/lib/dashboard-store'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import toast from 'react-hot-toast'

interface ConsentLog {
  id: string
  acceptedByName: string
  acceptedRole: string
  termsVersion: string
  acceptedAt: string
}

interface ActivationState {
  enabled: boolean
  termsVersion: string
  latestConsent: ConsentLog | null
  consentLogs: ConsentLog[]
}

export default function KasQrisActivatePage() {
  const params = useParams()
  const router = useRouter()
  const confirm = useConfirm()
  const orgSlug = params.orgSlug as string
  const store = useDashboardStore()
  const role = store.getCurrentRole(orgSlug) || 'member'
  const isBendahara = role === 'bendahara'

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activation, setActivation] = useState<ActivationState | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deactivating, setDeactivating] = useState(false)

  const loadState = async () => {
    setLoadError(null)
    try {
      const res = await api.get(`/org-financial/${orgSlug}/kas-digital`)
      setActivation(res.data?.activation || null)
    } catch (err: any) {
      setLoadError(err?.response?.data?.error || 'Waduh, data ketentuan belum bisa dimuat.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (orgSlug) loadState()
  }, [orgSlug])

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!agreed) {
      toast.error('Centang persetujuan ketentuannya dulu ya.')
      return
    }
    setSubmitting(true)
    try {
      const res = await api.post(`/org-financial/${orgSlug}/kas-digital/activate`, {
        acceptedTerms: true,
        termsVersion: activation?.termsVersion || 'v1.0-2026-12-11'
      })
      setActivation(res.data?.activation || null)
      toast.success('Mantap! Fitur Bayar Kas QRIS udah aktif.')
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Gagal mengaktifkan fitur Bayar Kas QRIS.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeactivate = async () => {
    const ok = await confirm({
      title: 'Nonaktifkan Bayar Kas QRIS?',
      message: 'Anggota gak akan bisa bayar kas pakai QRIS sampai kamu aktifin lagi nanti. Saldo yang sudah masuk tetap aman dan bisa ditarik.',
      confirmText: 'Ya, Nonaktifkan',
      variant: 'danger'
    })
    if (!ok) return

    setDeactivating(true)
    try {
      const res = await api.post(`/org-financial/${orgSlug}/kas-digital/deactivate`)
      setActivation(res.data?.activation || null)
      setAgreed(false)
      toast.success('Fitur Bayar Kas QRIS udah dinonaktifkan.')
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Gagal menonaktifkan fitur Bayar Kas QRIS.')
    } finally {
      setDeactivating(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 max-w-3xl mx-auto space-y-4" aria-busy="true">
        <p className="text-xs font-medium text-slate-500">Lagi nyiapin halaman ketentuan Kas QRIS...</p>
        <div className="h-32 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        <div className="h-80 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 max-w-3xl mx-auto">
        <div className="bg-white border border-rose-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h1 className="text-base font-bold text-slate-900">Halaman Belum Kebuka Nih</h1>
              <p className="text-xs text-slate-600 mt-1">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              loadState()
            }}
            className="min-h-[44px] px-4 py-2 bg-[#0087FF] hover:bg-[#006BD1] text-white text-xs font-semibold rounded-xl"
          >
            Coba Muat Ulang
          </button>
        </div>
      </div>
    )
  }

  const isEnabled = Boolean(activation?.enabled)

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 px-4 sm:px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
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
                Aktivasi & Ketentuan Kas QRIS
              </h1>
              <p className="text-xs text-slate-600">
                Baca dulu aturannya sebelum fitur bayar kas pakai QRIS dibuka untuk seluruh anggota.
              </p>
            </div>
          </div>

          <span
            className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
              isEnabled
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {isEnabled ? 'Aktif' : 'Belum Aktif'}
          </span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Status Banner */}
        {isEnabled ? (
          <div className="bg-white border-2 border-emerald-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900">
                  Sip! Fitur Bayar Kas QRIS Sudah Aktif
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Seluruh anggota sekarang bisa bayar iuran kas pakai QRIS langsung di aplikasi, dan Bendahara bisa tarik saldo lewat Kas Digital.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <Link
                href={`/org/${orgSlug}/financial/dues`}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 bg-[#0087FF] hover:bg-[#006BD1] text-white text-xs font-semibold rounded-xl transition-colors"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>Buka Halaman Iuran Kas</span>
              </Link>
              <Link
                href={`/org/${orgSlug}/financial/withdraw`}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl transition-colors"
              >
                <span>Buka Kas Digital & Tarik Dana</span>
              </Link>
              {isBendahara && (
                <button
                  type="button"
                  onClick={handleDeactivate}
                  disabled={deactivating}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold rounded-xl transition-colors disabled:opacity-50"
                >
                  {deactivating ? 'Menonaktifkan...' : 'Nonaktifkan Kas QRIS'}
                </button>
              )}
            </div>
          </div>
        ) : null}

        {/* Full Terms & Conditions Document */}
        <article className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0087FF] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Syarat & Ketentuan Layanan Kas Digital QRIS KitaAtur
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Versi {activation?.termsVersion || 'v1.0-2026-12-11'} • Terintegrasi KitaPay
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
            <section className="space-y-1.5">
              <h3 className="font-bold text-slate-900">1. Mekanisme Pembayaran Kas via QRIS</h3>
              <p className="text-xs sm:text-sm text-slate-600">
                Setiap pembayaran iuran kas anggota menggunakan QRIS diproses melalui layanan payment gateway KitaPay. Nominal kas yang dibayarkan masuk <strong>100% utuh</strong> ke saldo kas organisasi dan otomatis tercatat ke buku kas sebagai pemasukan kategori <em>Iuran Kas</em> begitu status transaksi lunas.
              </p>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-slate-900">2. Biaya Pemrosesan KitaPay</h3>
              <p className="text-xs sm:text-sm text-slate-600">
                Biaya pemrosesan QRIS dibebankan langsung ke pembayar (anggota yang melakukan scan) agar kas organisasi tidak terpotong:
              </p>
              <ul className="list-disc pl-5 text-xs sm:text-sm text-slate-600 space-y-1">
                <li>Transaksi nominal <strong>Rp 1 - Rp 100.000</strong>: biaya flat <strong>Rp 1.500</strong> per transaksi.</li>
                <li>Transaksi nominal <strong>di atas Rp 100.000</strong>: biaya <strong>1,5%</strong> dari nominal kas.</li>
              </ul>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-slate-900">3. Jadwal Settlement Dana</h3>
              <p className="text-xs sm:text-sm text-slate-600">
                Dana kas QRIS yang berstatus lunas akan masuk ke status <em>Menunggu Settlement</em> terlebih dahulu dan otomatis berpindah menjadi <strong>Saldo Siap Tarik pada H+1 pukul 12.00 WIB</strong>.
              </p>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-slate-900">4. Ketentuan Penarikan Dana oleh Bendahara</h3>
              <ul className="list-disc pl-5 text-xs sm:text-sm text-slate-600 space-y-1">
                <li>Hanya pengurus dengan peran <strong>Bendahara</strong> yang berhak mengajukan penarikan dana.</li>
                <li>Channel penarikan resmi yang didukung: <strong>Bank Jago, SeaBank, DANA, dan GoPay</strong>.</li>
                <li>Minimal penarikan sebesar <strong>Rp 10.000</strong> per pengajuan dengan biaya admin penarikan <strong>Rp 0 (Gratis)</strong>.</li>
                <li>Pengajuan penarikan hanya diproses pada jam operasional KitaPay: <strong>Senin - Jumat, pukul 09.00 - 20.00 WIB</strong>.</li>
              </ul>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-slate-900">5. Tanggung Jawab & Pencatatan Persetujuan</h3>
              <p className="text-xs sm:text-sm text-slate-600">
                Bendahara bertanggung jawab penuh atas kebenaran nomor rekening/e-wallet serta nama pemilik rekening tujuan saat mengajukan penarikan dana. Dengan menyetujui halaman ini, sistem KitaAtur akan menyimpan catatan digital berupa nama akun Bendahara, waktu persetujuan, dan versi ketentuan sebagai bukti sah aktivasi fitur.
              </p>
            </section>
          </div>

          {/* Activation Action Box */}
          {!isEnabled && (
            <div className="pt-6 border-t border-slate-200 space-y-4">
              {!isBendahara ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Cuma pengurus dengan peran <strong>Bendahara</strong> yang bisa menyetujui ketentuan dan mengaktifkan fitur Bayar Kas QRIS ya.
                  </span>
                </div>
              ) : (
                <form onSubmit={handleActivate} className="space-y-4">
                  <label className="flex items-start gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:border-[#0087FF]/50 transition-colors">
                    <input
                      type="checkbox"
                      checked={agreed}
                      onChange={(e) => setAgreed(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#0087FF] focus:ring-[#0087FF]"
                    />
                    <span className="text-xs sm:text-sm font-medium text-slate-700 leading-relaxed">
                      Saya selaku <strong>Bendahara</strong> udah baca, paham, dan setuju sama seluruh syarat & ketentuan layanan Bayar Kas QRIS dan Penarikan Dana KitaPay di atas.
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => router.push(`/org/${orgSlug}/financial/dues`)}
                      className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
                    >
                      Nanti Dulu
                    </button>
                    <button
                      type="submit"
                      disabled={!agreed || submitting}
                      className="min-h-[44px] px-6 py-2.5 bg-[#0087FF] hover:bg-[#006BD1] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Lagi Mengaktifkan...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>Setuju & Aktifkan Kas QRIS</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </article>

        {/* Consent Audit Log */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#0087FF]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">Catatan / Log Persetujuan Ketentuan</h2>
          </div>

          {!activation?.consentLogs || activation.consentLogs.length === 0 ? (
            <p className="text-xs text-slate-500">
              Belum ada catatan persetujuan. Log otomatis tersimpan begitu Bendahara menyetujui ketentuan di atas.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {activation.consentLogs.map((log) => (
                <div key={log.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {log.termsVersion === 'DEACTIVATED' ? 'Dinonaktifkan oleh' : 'Disetujui oleh'}{' '}
                      {log.acceptedByName}{' '}
                      <span className="text-slate-500 font-normal uppercase">({log.acceptedRole})</span>
                    </p>
                    <p className="text-slate-500 mt-0.5">
                      {log.termsVersion === 'DEACTIVATED'
                        ? 'Status: Fitur Bayar Kas QRIS dimatikan'
                        : `Versi Ketentuan: ${log.termsVersion}`}
                    </p>
                  </div>
                  <span className="text-slate-600 font-medium">
                    {new Date(log.acceptedAt).toLocaleString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}{' '}
                    WIB
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}

