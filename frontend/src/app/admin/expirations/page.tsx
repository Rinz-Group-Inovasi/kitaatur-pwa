'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  Search,
  Crown,
  AlertTriangle,
  CheckCircle2,
  X,
  Loader2,
  RefreshCw,
  Users,
  HardDrive,
  Network,
  Globe,
  SlidersHorizontal,
  ArrowRight,
  Infinity as InfinityIcon
} from 'lucide-react'
import toast from 'react-hot-toast'
import { api } from '@/lib/api'

interface AdminOrgQuotaItem {
  id: string
  name: string
  slug: string
  logo_url: string | null
  is_edu: boolean | null
  is_school: boolean
  owner_name: string | null
  owner_email: string | null
  status: 'unlimited' | 'near_limit' | 'in_bio_grace' | 'addon_active' | 'freemium'
  is_unlimited_override: boolean
  is_branch: boolean
  family_code: string | null
  parent_id: string | null
  parent_name: string | null
  parent_slug: string | null
  members_count: number
  member_limit: number
  extra_member_slots: number
  member_percent: number
  storage_used_bytes: number
  storage_own_bytes: number
  storage_limit_bytes: number
  extra_storage_mb?: number
  extra_storage_gb: number
  storage_percent: number
  storage_shared_from_parent: boolean
  storage_shared_with_branches: boolean
  fam_links_used: number
  fam_links_limit: number
  extra_fam_link_slots: number
  in_bio: {
    status: 'inactive' | 'active' | 'grace_period' | 'expired'
    expiresAt: string | null
    graceUntil: string | null
    daysLeft: number
    graceDaysLeft: number
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export default function AdminQuotasPage() {
  const [items, setItems] = useState<AdminOrgQuotaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'near_limit' | 'family' | 'in_bio' | 'unlimited' | 'freemium'>('all')

  const [editModal, setEditModal] = useState<{
    isOpen: boolean
    org: AdminOrgQuotaItem | null
    extraMembers: number
    extraStorageMb: number
    extraFamLinks: number
    addInBioDays: number
    isUnlimited: boolean
    submitting: boolean
  }>({
    isOpen: false,
    org: null,
    extraMembers: 0,
    extraStorageMb: 0,
    extraFamLinks: 0,
    addInBioDays: 0,
    isUnlimited: false,
    submitting: false
  })

  const fetchQuotas = async () => {
    setLoadError(null)
    try {
      const res = await api.get('/admin/expirations')
      setItems(Array.isArray(res.data) ? res.data : [])
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Gagal memuat data kuota organisasi.'
      console.error('Failed to fetch org quotas:', err)
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    fetchQuotas()
  }, [])

  // Antislop R-32: Escape closes edit quota modal
  useEffect(() => {
    if (!editModal.isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditModal((prev) => ({ ...prev, isOpen: false }))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editModal.isOpen])

  const openEditModal = (org: AdminOrgQuotaItem) => {
    setEditModal({
      isOpen: true,
      org,
      extraMembers: org.extra_member_slots || 0,
      extraStorageMb: org.extra_storage_mb ?? Math.round((org.extra_storage_gb || 0) * 1024),
      extraFamLinks: org.extra_fam_link_slots || 0,
      addInBioDays: 0,
      isUnlimited: Boolean(org.is_unlimited_override),
      submitting: false
    })
  }

  const handleSaveQuota = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editModal.org) return
    setEditModal((prev) => ({ ...prev, submitting: true }))

    try {
      const payload: any = {
        org_id: editModal.org.id,
        extra_member_slots: editModal.extraMembers,
        is_unlimited_override: editModal.isUnlimited
      }

      if (!editModal.org.is_branch) {
        payload.extra_storage_mb = editModal.extraStorageMb
        payload.extra_fam_link_slots = editModal.extraFamLinks
      }

      if (editModal.addInBioDays > 0) {
        payload.in_bio_days = editModal.addInBioDays
      }

      await api.post('/admin/quotas/adjust', payload)
      toast.success(`Kuota ${editModal.org.name} berhasil diperbarui!`)
      setEditModal((prev) => ({ ...prev, isOpen: false, submitting: false }))
      fetchQuotas()
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Gagal memperbarui kuota workspace')
      setEditModal((prev) => ({ ...prev, submitting: false }))
    }
  }

  const counts = {
    all: items.length,
    near_limit: items.filter((i) => i.status === 'near_limit').length,
    family: items.filter((i) => i.is_branch || i.fam_links_used > 0).length,
    in_bio: items.filter((i) => i.in_bio?.status === 'active' || i.in_bio?.status === 'grace_period').length,
    unlimited: items.filter((i) => i.is_unlimited_override).length,
    freemium: items.filter((i) => !i.is_unlimited_override).length
  }

  const filtered = items.filter((item) => {
    const q = search.trim().toLowerCase()
    const matchSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.slug.toLowerCase().includes(q) ||
      (item.owner_email && item.owner_email.toLowerCase().includes(q)) ||
      (item.owner_name && item.owner_name.toLowerCase().includes(q)) ||
      (item.parent_name && item.parent_name.toLowerCase().includes(q))

    if (!matchSearch) return false
    if (filter === 'near_limit') return item.status === 'near_limit'
    if (filter === 'family') return item.is_branch || item.fam_links_used > 0
    if (filter === 'in_bio') return item.in_bio?.status === 'active' || item.in_bio?.status === 'grace_period'
    if (filter === 'unlimited') return item.is_unlimited_override
    if (filter === 'freemium') return !item.is_unlimited_override
    return true
  })

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Kuota, Add-on & In-Bio Organisasi</h1>
          <p className="text-sm text-slate-600 mt-1">
            Pantau kapasitas member (30+ekstra), penyimpanan (50 MB+ekstra, shared dari Induk), Fam Link (3+ekstra), dan masa aktif In-Bio Link.
          </p>
        </div>

        <button
          onClick={() => {
            setRefreshing(true)
            fetchQuotas()
          }}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-xl shadow-2xs self-start"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          Segarkan Data
        </button>
      </div>

      {/* Filters & Search */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-2xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari nama organisasi, slug, email ketua, atau nama induk..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0087FF]"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `Semua (${counts.all})` },
            { id: 'near_limit', label: `Hampir Penuh ≥80% (${counts.near_limit})` },
            { id: 'family', label: `Fam Induk / Cabang (${counts.family})` },
            { id: 'in_bio', label: `In-Bio Aktif (${counts.in_bio})` },
            { id: 'unlimited', label: `Unlimited (${counts.unlimited})` },
            { id: 'freemium', label: `Freemium / Add-on (${counts.freemium})` }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id as any)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors ${
                filter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <p className="text-xs font-medium text-slate-500">Memuat kuota seluruh organisasi...</p>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : loadError && items.length === 0 ? (
        <div className="bg-white border border-rose-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Gagal Memuat Data Kuota</h2>
              <p className="text-xs text-slate-600 mt-1">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              fetchQuotas()
            }}
            className="min-h-[44px] px-4 py-2 bg-[#0087FF] hover:bg-[#006BD1] text-white text-xs font-semibold rounded-xl"
          >
            Muat Ulang
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
          Tidak ada organisasi yang cocok dengan filter saat ini.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((org) => {
            const memberHot = !org.is_unlimited_override && org.member_percent >= 80
            const storageHot = !org.is_unlimited_override && org.storage_percent >= 80

            return (
              <div
                key={org.id}
                className={`bg-white rounded-2xl p-5 border shadow-2xs transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  memberHot || storageHot
                    ? 'border-amber-300 bg-amber-50/20'
                    : org.is_unlimited_override
                      ? 'border-blue-200/80'
                      : 'border-slate-200'
                }`}
              >
                {/* Org identity */}
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center font-black text-slate-600 overflow-hidden shrink-0">
                    {org.logo_url ? (
                      <img src={org.logo_url} alt={org.name} className="w-full h-full object-cover" />
                    ) : (
                      org.name.charAt(0).toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-sm truncate">{org.name}</h3>
                      {org.is_unlimited_override ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-[#007AE6]">
                          <InfinityIcon className="w-3 h-3" /> Unlimited
                        </span>
                      ) : org.is_branch ? (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                          Cabang • {org.parent_name}
                        </span>
                      ) : org.fam_links_used > 0 ? (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                          Induk Fam ({org.fam_links_used} cabang)
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          Freemium
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-slate-400">/{org.slug}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-500">
                      {org.owner_name && (
                        <span className="inline-flex items-center gap-1">
                          <Crown className="w-3.5 h-3.5 text-amber-500" /> {org.owner_name}
                        </span>
                      )}
                      {org.owner_email && <span className="text-slate-400">{org.owner_email}</span>}
                    </div>

                    {/* Live Quota Chips */}
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border ${
                          memberHot
                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 text-[#0087FF]" />
                        Member: {org.members_count} / {org.is_unlimited_override ? '∞' : org.member_limit}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border ${
                          storageHot
                            ? 'bg-rose-50 border-rose-200 text-rose-700'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <HardDrive className="w-3.5 h-3.5 text-emerald-600" />
                        Storage: {formatBytes(org.storage_used_bytes)} /{' '}
                        {org.is_unlimited_override ? '∞' : formatBytes(org.storage_limit_bytes)}
                        {org.storage_shared_from_parent && (
                          <span className="text-[10px] font-semibold text-[#0087FF]">(Pool Induk)</span>
                        )}
                        {org.storage_shared_with_branches && (
                          <span className="text-[10px] font-semibold text-emerald-700">(Pool Keluarga)</span>
                        )}
                      </span>

                      <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border bg-slate-50 border-slate-200 text-slate-700">
                        <Network className="w-3.5 h-3.5 text-[#0087FF]" aria-hidden="true" />
                        {org.is_branch
                          ? 'Fam Link: Cabang'
                          : `Fam Link: ${org.fam_links_used} / ${org.is_unlimited_override ? '∞' : org.fam_links_limit}`}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border ${
                          org.in_bio?.status === 'active'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : org.in_bio?.status === 'grace_period'
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        In-Bio:{' '}
                        {org.is_unlimited_override
                          ? 'Aktif (∞)'
                          : org.in_bio?.status === 'active'
                            ? `Aktif (${org.in_bio.daysLeft} hr)`
                            : org.in_bio?.status === 'grace_period'
                              ? `Tenggang (${org.in_bio.graceDaysLeft} hr)`
                              : org.in_bio?.status === 'expired'
                                ? 'Kedaluwarsa'
                                : 'Nonaktif'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => openEditModal(org)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0087FF] hover:bg-[#0077E6] text-white font-bold text-xs rounded-xl shadow-sm transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Atur Kuota
                  </button>
                  <Link
                    href={`/org/${org.slug}/dashboard`}
                    target="_blank"
                    className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors"
                    title="Buka Dashboard Workspace"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Adjust Quota Modal */}
      {editModal.isOpen && editModal.org && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-edit-quota-title"
          onClick={() => setEditModal((prev) => ({ ...prev, isOpen: false }))}
        >
          <form
            onSubmit={handleSaveQuota}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="admin-edit-quota-title" className="font-bold text-slate-900 text-lg">
                  Atur Kuota Workspace
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">{editModal.org.name}</p>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog atur kuota"
                onClick={() => setEditModal((prev) => ({ ...prev, isOpen: false }))}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Ekstra Slot Member (di atas dasar 30 → total {30 + editModal.extraMembers})
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={editModal.extraMembers}
                  onChange={(e) => setEditModal((p) => ({ ...p, extraMembers: Math.max(0, Number(e.target.value)) }))}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>

              {!editModal.org.is_branch ? (
                <>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Ekstra Storage MB (di atas dasar 50 MB → total {50 + editModal.extraStorageMb} MB)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={250}
                      value={editModal.extraStorageMb}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, extraStorageMb: Math.max(0, Number(e.target.value)) }))
                      }
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Ekstra Slot Fam Link (di atas dasar 3 → total {3 + editModal.extraFamLinks} cabang)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={3}
                      value={editModal.extraFamLinks}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, extraFamLinks: Math.max(0, Number(e.target.value)) }))
                      }
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                    />
                  </div>
                </>
              ) : (
                <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl text-slate-700">
                  Workspace ini adalah cabang dari <strong>{editModal.org.parent_name}</strong>. Storage mengikuti pool Induk dan cabang tidak dapat menambah sub-cabang.
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tambah Masa Aktif In-Bio Link (hari, 0 = tidak diubah)
                </label>
                <input
                  type="number"
                  min={0}
                  step={30}
                  value={editModal.addInBioDays}
                  onChange={(e) => setEditModal((p) => ({ ...p, addInBioDays: Math.max(0, Number(e.target.value)) }))}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>

              <label className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                <div>
                  <span className="font-bold text-slate-800 block">Unlimited Override (Sekolah / Khusus)</span>
                  <span className="text-[11px] text-slate-500">Bebaskan seluruh batas kuota & aktifkan In-Bio permanen</span>
                </div>
                <input
                  type="checkbox"
                  checked={editModal.isUnlimited}
                  onChange={(e) => setEditModal((p) => ({ ...p, isUnlimited: e.target.checked }))}
                  className="w-5 h-5 accent-[#0087FF]"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditModal((prev) => ({ ...prev, isOpen: false }))}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={editModal.submitting}
                className="flex-1 py-2.5 bg-[#0087FF] hover:bg-[#0077E6] disabled:opacity-60 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5"
              >
                {editModal.submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Simpan Kuota
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
