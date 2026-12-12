'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Users,
  HardDrive,
  Network,
  Globe,
  Plus,
  Minus,
  Tag,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ExternalLink,
  Receipt,
  X
} from 'lucide-react'
import { api } from '@/lib/api'
import { calculateSubscriptionPrice } from '@/lib/pricing'
import toast from 'react-hot-toast'

export type AddonType = 'extra_member' | 'extra_storage' | 'extra_fam_link' | 'in_bio_monthly'

export interface WorkspaceQuotaSummary {
  organizationId: string
  isBranch?: boolean
  parent?: { id: string; name: string; slug: string } | null
  isUnlimitedOverride: boolean
  members: { used: number; base: number; extra: number; limit: number; percentUsed: number }
  storage: {
    usedBytes: number
    ownUsedBytes?: number
    mediaBytes: number
    dataBytes: number
    baseBytes: number
    extraBytes: number
    limitBytes: number
    percentUsed: number
    isUnlimitedOverride?: boolean
    isSharedFromParent?: boolean
    isSharedWithBranches?: boolean
    sharedOwner?: { id: string; name: string; slug: string } | null
    warningLevel: 'ok' | 'warning' | 'critical'
  }
  famLinks: {
    used: number
    base: number
    extra: number
    limit: number
    isBranchBlocked?: boolean
    percentUsed: number
  }
  inBio: {
    status: 'inactive' | 'active' | 'grace_period' | 'expired'
    isPublicAccessible: boolean
    canEdit: boolean
    expiresAt: string | null
    graceUntil: string | null
    daysLeft: number
    graceDaysLeft: number
  }
  catalog: Array<{
    code: AddonType
    name: string
    description: string
    unitPrice: number
    cycle: 'lifetime' | 'monthly'
  }>
  transactions: Array<{
    id: string
    addon_type: string
    quantity: number
    amount_paid: number
    status: string
    created_at: string
    applied_at: string | null
  }>
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

const ADDON_META: Record<
  AddonType,
  { title: string; unitLabel: string; price: number; cycleLabel: string; icon: any; accent: string }
> = {
  extra_member: {
    title: 'Ekstra Member',
    unitLabel: '+10 slot member',
    price: 20000,
    cycleLabel: 'Sekali bayar, awet selamanya',
    icon: Users,
    accent: 'text-[#0087FF] bg-blue-50'
  },
  extra_storage: {
    title: 'Ekstra Penyimpanan',
    unitLabel: '+250 MB penyimpanan',
    price: 20000,
    cycleLabel: 'Sekali bayar, awet selamanya',
    icon: HardDrive,
    accent: 'text-emerald-600 bg-emerald-50'
  },
  extra_fam_link: {
    title: 'Ekstra Fam Link',
    unitLabel: '+3 slot cabang',
    price: 20000,
    cycleLabel: 'Sekali bayar, awet selamanya',
    icon: Network,
    accent: 'text-slate-700 bg-slate-100'
  },
  in_bio_monthly: {
    title: 'In-Bio Link Khusus',
    unitLabel: '30 hari (+7 hari tenggang)',
    price: 10000,
    cycleLabel: 'Bulanan',
    icon: Globe,
    accent: 'text-amber-600 bg-amber-50'
  }
}

export function WorkspaceQuotaSection({
  orgSlug,
  canPurchase = true
}: {
  orgSlug: string
  canPurchase?: boolean
}) {
  const router = useRouter()
  const [quota, setQuota] = useState<WorkspaceQuotaSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedAddon, setSelectedAddon] = useState<AddonType | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [voucherInput, setVoucherInput] = useState('')
  const [appliedVoucher, setAppliedVoucher] = useState<{ code: string; discountAmount: number } | null>(null)
  const [voucherLoading, setVoucherLoading] = useState(false)
  const [checkoutLoading, setCheckoutLoading] = useState(false)

  const loadQuota = async () => {
    setLoadError(null)
    try {
      const res = await api.get(`/org/${orgSlug}/quota`)
      setQuota(res.data)
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Waduh, info kuota belum bisa dimuat. Coba lagi ya.'
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (orgSlug) loadQuota()
  }, [orgSlug])

  // Antislop R-32: close checkout dialog with Escape key
  useEffect(() => {
    if (!selectedAddon) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedAddon(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedAddon])

  const openBuyModal = (addon: AddonType, initialQty = 1) => {
    setSelectedAddon(addon)
    setQuantity(Math.max(1, initialQty))
    setVoucherInput('')
    setAppliedVoucher(null)
  }

  const activeMeta = selectedAddon ? ADDON_META[selectedAddon] : null
  const baseAmount = activeMeta ? activeMeta.price * quantity : 0
  const pricing = calculateSubscriptionPrice(baseAmount, appliedVoucher?.discountAmount || 0)

  const handleApplyVoucher = async () => {
    if (!voucherInput.trim() || !selectedAddon) return
    setVoucherLoading(true)
    try {
      const res = await api.post('/payment/validate-voucher', {
        code: voucherInput.trim(),
        planType: selectedAddon,
        baseAmount
      })
      setAppliedVoucher({
        code: res.data.voucher.code,
        discountAmount: Number(res.data.discountAmount || 0)
      })
      toast.success(`Yeay! Voucher ${res.data.voucher.code} udah kepakai.`)
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Kode vouchernya gak ketemu atau udah habis nih.')
    } finally {
      setVoucherLoading(false)
    }
  }

  const handleConfirmCheckout = async () => {
    if (!selectedAddon || !quota) return
    setCheckoutLoading(true)
    try {
      const res = await api.post('/payment/addon-checkout', {
        organizationId: quota.organizationId,
        addonType: selectedAddon,
        quantity,
        voucherCode: appliedVoucher?.code || undefined
      })

      if (res.data.isFree) {
        toast.success(res.data.message || 'Add-on langsung aktif!')
        setSelectedAddon(null)
        await loadQuota()
        return
      }

      if (res.data.addonTransactionId) {
        toast.success('Tagihan QRIS KitaPay berhasil dibuat!')
        router.push(`/payment/${res.data.addonTransactionId}`)
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Gagal membuat tagihan add-on')
    } finally {
      setCheckoutLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Memuat kuota workspace">
        <p className="text-xs font-medium text-slate-500">Memuat informasi kuota workspace...</p>
        <div className="h-24 bg-slate-200/80 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="h-28 bg-slate-200/80 rounded-2xl animate-pulse" />
          <div className="h-28 bg-slate-200/80 rounded-2xl animate-pulse" />
        </div>
      </div>
    )
  }

  if (loadError && !quota) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-6 space-y-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Gagal Memuat Kuota Workspace</h3>
            <p className="text-xs text-slate-600 mt-1">{loadError}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true)
            loadQuota()
          }}
          className="min-h-[44px] px-4 py-2 bg-[#0087FF] hover:bg-[#006BD1] text-white text-xs font-semibold rounded-xl transition-colors"
        >
          Coba Muat Ulang
        </button>
      </div>
    )
  }

  if (!quota) return null

  return (
    <div className="space-y-6">
      {/* Ringkasan Skema Workspace (1 focal point bersih sesuai palet KitaAtur) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0087FF]">
            {quota.isUnlimitedOverride ? 'Workspace Unlimited Override' : 'Paket Dasar Freemium (Rp 0)'}
          </p>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Semua fitur inti terbuka penuh tanpa biaya bulanan
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed max-w-xl">
            Presensi, kas dan keuangan, inventaris, laporan kegiatan, serta arsip surat aktif penuh. Tambah kapasitas di bawah hanya saat workspace membutuhkannya.
          </p>
        </div>
      </div>

      {/* Warning banner bila member penuh / melebihi batas */}
      {!quota.isUnlimitedOverride && quota.members.used >= quota.members.limit && (() => {
        const excess = Math.max(0, quota.members.used - quota.members.limit)
        const suggestedPacks = Math.max(1, Math.ceil(excess / 10))
        const isOver = excess > 0
        return (
          <div
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-3 text-xs ${
              isOver
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-3 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  {isOver
                    ? `Kuota Anggota Kelebihan ${excess} Orang (${quota.members.used} / ${quota.members.limit})`
                    : `Slot Anggota Udah Penuh (${quota.members.used} / ${quota.members.limit})`}
                </p>
                <p className="mt-0.5 opacity-90 leading-relaxed">
                  {isOver
                    ? `Ada ${excess} anggota yang kelebihan kuota. Tambah ${suggestedPacks}x Ekstra Member (+${suggestedPacks * 10} slot) biar semua anggota aman tercatat dan anggota baru bisa gabung lagi.`
                    : 'Anggota baru belum bisa gabung atau diundang sebelum kamu nambah slot Ekstra Member (+10 slot).'}
                </p>
              </div>
            </div>
            {canPurchase && (
              <button
                type="button"
                onClick={() => openBuyModal('extra_member', suggestedPacks)}
                className="min-h-[40px] px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl shrink-0"
              >
                {isOver ? `Tambah +${suggestedPacks * 10} Slot` : 'Tambah +10 Slot'}
              </button>
            )}
          </div>
        )
      })()}

      {/* Warning banner bila Fam Link penuh / kelebihan */}
      {!quota.isUnlimitedOverride && !quota.famLinks.isBranchBlocked && quota.famLinks.used >= quota.famLinks.limit && (() => {
        const excessFam = Math.max(0, quota.famLinks.used - quota.famLinks.limit)
        const suggestedFamPacks = Math.max(1, Math.ceil(excessFam / 3))
        const isOverFam = excessFam > 0
        return (
          <div
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-3 text-xs ${
              isOverFam
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-3 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  {isOverFam
                    ? `Slot Fam Link Kelebihan ${excessFam} Cabang (${quota.famLinks.used} / ${quota.famLinks.limit})`
                    : `Slot Fam Link Udah Penuh (${quota.famLinks.used} / ${quota.famLinks.limit})`}
                </p>
                <p className="mt-0.5 opacity-90 leading-relaxed">
                  {isOverFam
                    ? `Ada ${excessFam} cabang yang melebihi batas. Tambah ${suggestedFamPacks}x Ekstra Fam Link (+${suggestedFamPacks * 3} slot) biar semua cabang tercatat rapi dan bisa nambah cabang baru.`
                    : 'Tambah slot Ekstra Fam Link (+3 cabang) kalau mau sambungin organisasi cabang baru.'}
                </p>
              </div>
            </div>
            {canPurchase && (
              <button
                type="button"
                onClick={() => openBuyModal('extra_fam_link', suggestedFamPacks)}
                className="min-h-[40px] px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl shrink-0"
              >
                {isOverFam ? `Tambah +${suggestedFamPacks * 3} Cabang` : 'Tambah +3 Cabang'}
              </button>
            )}
          </div>
        )
      })()}

      {/* Warning banner bila storage >= 80%, penuh, atau kelebihan batas */}
      {!quota.isUnlimitedOverride && !quota.storage.isUnlimitedOverride && (quota.storage.warningLevel !== 'ok' || quota.storage.usedBytes >= quota.storage.limitBytes) && (() => {
        const excessBytes = Math.max(0, quota.storage.usedBytes - quota.storage.limitBytes)
        const packBytes = 250 * 1024 * 1024
        const suggestedStoragePacks = Math.max(1, Math.ceil(excessBytes / packBytes))
        const isOverStorage = excessBytes > 0
        const isFullStorage = !isOverStorage && quota.storage.usedBytes >= quota.storage.limitBytes
        return (
          <div
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-3 text-xs ${
              isOverStorage || isFullStorage || quota.storage.warningLevel === 'critical'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-3 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  {isOverStorage
                    ? `Penyimpanan Kelebihan ${formatBytes(excessBytes)} (${formatBytes(quota.storage.usedBytes)} / ${formatBytes(quota.storage.limitBytes)})`
                    : isFullStorage
                      ? `Penyimpanan Udah Penuh (${formatBytes(quota.storage.usedBytes)} / ${formatBytes(quota.storage.limitBytes)})`
                      : `Penyimpanan Hampir Penuh (${quota.storage.percentUsed}% • ${formatBytes(quota.storage.usedBytes)} / ${formatBytes(quota.storage.limitBytes)})`}
                </p>
                <p className="mt-0.5 opacity-90 leading-relaxed">
                  {isOverStorage
                    ? quota.storage.isSharedFromParent
                      ? `Pemakaian keluarga udah melebihi kuota induk. Pengurus induk perlu nambah ${suggestedStoragePacks}x Ekstra Penyimpanan (+${suggestedStoragePacks * 250} MB).`
                      : `Tambah ${suggestedStoragePacks}x Ekstra Penyimpanan (+${suggestedStoragePacks * 250} MB) biar unggah gambar serta pencatatan presensi & kas baru bisa jalan lagi.`
                    : isFullStorage
                      ? 'Unggah gambar, presensi, dan catatan kas baru bakal tertahan sampai kapasitas penyimpanan ditambah.'
                      : 'Bila mencapai 100%, unggah gambar serta pencatatan presensi & keuangan baru akan tertahan sementara.'}
                </p>
              </div>
            </div>
            {canPurchase && !quota.storage.isSharedFromParent && (
              <button
                type="button"
                onClick={() => openBuyModal('extra_storage', suggestedStoragePacks)}
                className="min-h-[40px] px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl shrink-0"
              >
                Tambah +{suggestedStoragePacks * 250} MB
              </button>
            )}
          </div>
        )
      })()}

      {(quota.inBio.status === 'grace_period' || quota.inBio.status === 'expired') && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-3 text-xs ${
            quota.inBio.status === 'expired'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-start gap-3 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">
                {quota.inBio.status === 'expired'
                  ? 'In-Bio Link Udah Kedaluwarsa'
                  : `In-Bio Link dalam Masa Tenggang (${quota.inBio.graceDaysLeft} hari tersisa)`}
              </p>
              <p className="mt-0.5 opacity-90">
                {quota.inBio.status === 'expired'
                  ? 'Halaman publik In-Bio lagi disembunyiin (data link kamu tetap aman). Perpanjang Rp 10.000/bulan biar aktif lagi.'
                  : 'Halaman publik masih bisa diakses selama masa tenggang. Perpanjang Rp 10.000/bulan biar gak nonaktif.'}
              </p>
            </div>
          </div>
          {canPurchase && (
            <button
              type="button"
              onClick={() => openBuyModal('in_bio_monthly')}
              className="min-h-[40px] px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl shrink-0"
            >
              Perpanjang
            </button>
          )}
        </div>
      )}

      {/* Meteran Kuota */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Members */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="w-4 h-4 text-[#0087FF]" /> Anggota Workspace
            </div>
            <span className="text-xs font-extrabold text-slate-700">
              {quota.isUnlimitedOverride ? `${quota.members.used} / ∞` : `${quota.members.used} / ${quota.members.limit}`}
            </span>
          </div>
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${quota.members.percentUsed >= 95 ? 'bg-rose-500' : 'bg-[#0087FF]'}`}
              style={{ width: `${quota.members.percentUsed}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Dasar {quota.members.base} + Ekstra {quota.members.extra} slot (tamu/siswa QR tidak dihitung)
          </p>
        </div>

        {/* Storage */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <HardDrive className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">
                {quota.storage.isSharedFromParent
                  ? 'Penyimpanan Bersama Induk'
                  : quota.storage.isSharedWithBranches
                    ? 'Penyimpanan Bersama Keluarga'
                    : 'Penyimpanan Total'}
              </span>
            </div>
            <span className="text-xs font-extrabold text-slate-700 shrink-0">
              {quota.storage.isUnlimitedOverride || quota.isUnlimitedOverride
                ? `${formatBytes(quota.storage.usedBytes)} / ∞`
                : `${formatBytes(quota.storage.usedBytes)} / ${formatBytes(quota.storage.limitBytes)}`}
            </span>
          </div>
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${
                quota.storage.percentUsed >= 95
                  ? 'bg-rose-500'
                  : quota.storage.percentUsed >= 80
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              }`}
              style={{ width: `${quota.storage.percentUsed}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            {quota.storage.isSharedFromParent && quota.parent ? (
              <>
                Berbagi pool dari <strong>{quota.parent.name}</strong> • Pemakaian cabang ini:{' '}
                {formatBytes(quota.storage.ownUsedBytes || 0)}
              </>
            ) : (
              <>
                CDN Gambar: {formatBytes(quota.storage.mediaBytes)} • Data Presensi & Kas:{' '}
                {formatBytes(quota.storage.dataBytes)}
              </>
            )}
          </p>
        </div>

        {/* Fam Link */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Network className="w-4 h-4 text-[#0087FF]" aria-hidden="true" /> Fam Link (Cabang)
            </div>
            <span className="text-xs font-extrabold text-slate-700">
              {quota.isBranch || quota.famLinks.isBranchBlocked
                ? 'Cabang'
                : quota.isUnlimitedOverride
                  ? `${quota.famLinks.used} / ∞`
                  : `${quota.famLinks.used} / ${quota.famLinks.limit}`}
            </span>
          </div>
          {quota.isBranch || quota.famLinks.isBranchBlocked ? (
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Tergabung di bawah induk <strong>{quota.parent?.name || 'Organisasi Induk'}</strong>. Workspace cabang tidak dapat menaungi cabang lain.
            </p>
          ) : (
            <>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0087FF] rounded-full"
                  style={{ width: `${quota.famLinks.percentUsed}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Dasar {quota.famLinks.base} + Ekstra {quota.famLinks.extra} cabang tertaut
              </p>
            </>
          )}
        </div>

        {/* In-Bio Link */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Globe className="w-4 h-4 text-amber-600" /> In-Bio Link
            </div>
            <span
              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                quota.inBio.status === 'active'
                  ? 'bg-emerald-100 text-emerald-700'
                  : quota.inBio.status === 'grace_period'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-slate-100 text-slate-500'
              }`}
            >
              {quota.inBio.status === 'active'
                ? `Aktif (${quota.inBio.daysLeft} hari)`
                : quota.inBio.status === 'grace_period'
                  ? `Tenggang (${quota.inBio.graceDaysLeft} hari)`
                  : quota.inBio.status === 'expired'
                    ? 'Kedaluwarsa'
                    : 'Belum Aktif'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Halaman profil & kumpulan tautan publik organisasi (Rp 10.000/bulan).
          </p>
          <div className="pt-1 flex items-center gap-2">
            <Link
              href={`/org/${orgSlug}/in-bio`}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0087FF] hover:underline"
            >
              Kelola Halaman In-Bio <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* Katalog Add-on */}
      <div className="space-y-3">
        <div>
          <h4 className="font-bold text-slate-900 text-sm">Beli Add-on Ekspansi Kapasitas</h4>
          <p className="text-xs text-slate-500">
            Pembayaran QRIS instan via KitaPay. Add-on kapasitas bersifat permanen (lifetime top-up).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(['extra_member', 'extra_storage', 'extra_fam_link', 'in_bio_monthly'] as AddonType[])
            .filter((code) => !(quota.isBranch && code === 'extra_fam_link'))
            .map((code) => {
              const meta = ADDON_META[code]
              const Icon = meta.icon
              const isSharedStorageOnBranch = Boolean(quota.isBranch && code === 'extra_storage')
              return (
                <div
                  key={code}
                  className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-[#0087FF]/50 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h5 className="font-bold text-slate-900 text-sm">{meta.title}</h5>
                      <p className="text-xs font-semibold text-slate-700">{meta.unitLabel}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {isSharedStorageOnBranch
                          ? `Berbagi pool dari ${quota.parent?.name || 'Induk'}`
                          : meta.cycleLabel}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="font-black text-slate-900 text-base">
                      Rp {meta.price.toLocaleString('id-ID')}
                    </span>
                    {isSharedStorageOnBranch ? (
                      quota.parent?.slug ? (
                        <Link
                          href={`/org/${quota.parent.slug}/settings`}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors"
                        >
                          Kelola di Induk
                        </Link>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-medium">Dikelola Induk</span>
                      )
                    ) : canPurchase ? (
                      <button
                        onClick={() => openBuyModal(code)}
                        className="px-3.5 py-1.5 bg-[#0087FF] hover:bg-[#0077E6] text-white text-xs font-bold rounded-xl transition-colors"
                      >
                        {code === 'in_bio_monthly' && quota.inBio.status !== 'inactive' ? 'Perpanjang' : 'Beli Add-on'}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-medium">Khusus Pengurus</span>
                    )}
                  </div>
                </div>
              )
            })}
        </div>
      </div>

      {/* Riwayat Pembelian Add-on */}
      {quota.transactions && quota.transactions.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Receipt className="w-4 h-4 text-slate-500" /> Riwayat Transaksi Add-on
          </div>
          <div className="divide-y divide-slate-100">
            {quota.transactions.slice(0, 8).map((tx) => {
              const meta = ADDON_META[tx.addon_type as AddonType]
              return (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 truncate">
                      {meta?.title || tx.addon_type} (x{tx.quantity})
                    </p>
                    <p className="text-slate-400 text-[11px]">
                      {new Date(tx.created_at).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-slate-900">
                      Rp {Number(tx.amount_paid).toLocaleString('id-ID')}
                    </span>
                    {tx.status === 'paid' ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                        Lunas
                      </span>
                    ) : tx.status === 'unpaid' ? (
                      <Link
                        href={`/payment/${tx.id}`}
                        className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px] hover:bg-amber-200"
                      >
                        Bayar
                      </Link>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-bold text-[10px] capitalize">
                        {tx.status}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      {selectedAddon && activeMeta && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="addon-checkout-title"
          onClick={() => setSelectedAddon(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="addon-checkout-title" className="font-bold text-slate-900 text-lg">
                  {activeMeta.title}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {activeMeta.unitLabel} ({activeMeta.cycleLabel})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAddon(null)}
                aria-label="Tutup dialog checkout"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Quantity */}
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3">
              <span className="text-xs font-semibold text-slate-700">
                {selectedAddon === 'in_bio_monthly' ? 'Durasi (Bulan)' : 'Jumlah Paket'}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Kurangi jumlah"
                  onClick={() => {
                    setQuantity((q) => Math.max(1, q - 1))
                    setAppliedVoucher(null)
                  }}
                  className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="font-bold text-slate-900 w-6 text-center">{quantity}</span>
                <button
                  type="button"
                  aria-label="Tambah jumlah"
                  onClick={() => {
                    setQuantity((q) => Math.min(20, q + 1))
                    setAppliedVoucher(null)
                  }}
                  className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Voucher */}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Kode voucher (opsional)"
                value={voucherInput}
                onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                className="flex-1 px-3 py-2 text-xs font-bold uppercase border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0087FF]"
              />
              <button
                type="button"
                onClick={handleApplyVoucher}
                disabled={voucherLoading || !voucherInput.trim()}
                className="px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl disabled:opacity-50"
              >
                {voucherLoading ? '...' : 'Pakai'}
              </button>
            </div>

            {/* Price Breakdown */}
            <div className="bg-slate-50 rounded-2xl p-4 space-y-2 text-xs border border-slate-200/80">
              <div className="flex justify-between text-slate-600">
                <span>Harga Dasar (x{quantity})</span>
                <span className="font-semibold text-slate-900">Rp {pricing.basePrice.toLocaleString('id-ID')}</span>
              </div>
              {appliedVoucher && pricing.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 font-semibold">
                  <span className="flex items-center gap-1">
                    <Tag className="w-3 h-3" /> Voucher ({appliedVoucher.code})
                  </span>
                  <span>- Rp {pricing.discountAmount.toLocaleString('id-ID')}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>PPN (11%)</span>
                <span className="font-semibold text-slate-900">Rp {pricing.ppn.toLocaleString('id-ID')}</span>
              </div>
              {pricing.paymentFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Biaya Layanan KitaPay ({pricing.feeLabel})</span>
                  <span className="font-semibold text-slate-900">Rp {pricing.paymentFee.toLocaleString('id-ID')}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-black text-slate-900">
                <span>Total Bayar</span>
                <span className="text-[#0087FF]">Rp {pricing.totalPayable.toLocaleString('id-ID')}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirmCheckout}
              disabled={checkoutLoading}
              className="w-full py-3.5 bg-[#0087FF] hover:bg-[#0077E6] disabled:opacity-60 text-white font-bold rounded-2xl text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#0087FF]/25"
            >
              {checkoutLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Membuat Tagihan QRIS...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" /> Bayar via KitaPay QRIS
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

