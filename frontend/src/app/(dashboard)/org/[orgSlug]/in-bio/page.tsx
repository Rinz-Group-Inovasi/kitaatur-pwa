'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Globe,
  Plus,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  Save,
  Loader2,
  AlertTriangle
} from 'lucide-react'
import { api } from '@/lib/api'
import toast from 'react-hot-toast'

interface BioLink {
  id: string
  title: string
  url: string
  active: boolean
}

export default function OrgInBioEditorPage() {
  const params = useParams()
  const router = useRouter()
  const orgSlug = params.orgSlug as string

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [purchasing, setPurchasing] = useState(false)
  const [copied, setCopied] = useState(false)

  const [org, setOrg] = useState<{ id: string; name: string; slug: string; logo_url: string | null } | null>(null)
  const [status, setStatus] = useState<{
    status: 'inactive' | 'active' | 'grace_period' | 'expired'
    canEdit: boolean
    daysLeft: number
    graceDaysLeft: number
    expiresAt: string | null
  } | null>(null)

  const [customSlug, setCustomSlug] = useState('')
  const [displayTitle, setDisplayTitle] = useState('')
  const [bioDescription, setBioDescription] = useState('')
  const [accent, setAccent] = useState('#0087FF')
  const [isPublished, setIsPublished] = useState(false)
  const [links, setLinks] = useState<BioLink[]>([])

  const loadData = async () => {
    try {
      const res = await api.get(`/in-bio/${orgSlug}`)
      setOrg(res.data.organization)
      setStatus(res.data.status)
      const b = res.data.bio
      setCustomSlug(b.custom_slug || res.data.organization.slug)
      setDisplayTitle(b.display_title || res.data.organization.name)
      setBioDescription(b.bio_description || '')
      setAccent(b.theme_config?.accent || '#0087FF')
      setIsPublished(Boolean(b.is_published))
      setLinks(Array.isArray(b.links) ? b.links : [])
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Gagal memuat halaman In-Bio Link')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (orgSlug) loadData()
  }, [orgSlug])

  const handleActivateOrRenew = async () => {
    if (!org) return
    setPurchasing(true)
    try {
      const res = await api.post('/payment/addon-checkout', {
        organizationId: org.id,
        addonType: 'in_bio_monthly',
        quantity: 1
      })
      if (res.data.isFree) {
        toast.success('In-Bio Link langsung aktif!')
        await loadData()
        return
      }
      if (res.data.addonTransactionId) {
        router.push(`/payment/${res.data.addonTransactionId}`)
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Gagal membuat tagihan In-Bio Link')
    } finally {
      setPurchasing(false)
    }
  }

  const handleAddLink = () => {
    setLinks((prev) => [
      ...prev,
      { id: `link_${Date.now()}`, title: '', url: 'https://', active: true }
    ])
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api.put(`/in-bio/${orgSlug}`, {
        custom_slug: customSlug,
        display_title: displayTitle,
        bio_description: bioDescription,
        theme_config: { accent, style: 'clean' },
        is_published: isPublished,
        links
      })
      toast.success('Sip, halaman In-Bio udah kesimpan!')
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Waduh, gagal nyimpan In-Bio. Coba lagi bentar ya.')
    } finally {
      setSaving(false)
    }
  }

  const publicUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/bio/${customSlug || orgSlug}`
      : `/bio/${customSlug || orgSlug}`

  const handleCopy = () => {
    navigator.clipboard.writeText(publicUrl)
    setCopied(true)
    toast.success('Tautan In-Bio disalin!')
    setTimeout(() => setCopied(false), 2000)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 max-w-2xl mx-auto animate-pulse space-y-4">
        <div className="h-8 w-48 bg-slate-200 rounded-lg" />
        <div className="h-44 bg-white rounded-2xl border border-slate-200" />
      </div>
    )
  }

  const canEdit = Boolean(status?.canEdit)

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24">
      <header className="sticky top-0 bg-white/90 backdrop-blur-md z-20 border-b border-slate-200/80 px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={`/org/${orgSlug}/settings`}
            aria-label="Kembali ke Pengaturan"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-slate-100 rounded-full text-slate-700"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">In-Bio Link Organisasi</h1>
            <p className="text-xs text-slate-500 truncate">{org?.name}</p>
          </div>
        </div>

        <span
          className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
            status?.status === 'active'
              ? 'bg-emerald-100 text-emerald-700'
              : status?.status === 'grace_period'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-slate-200 text-slate-600'
          }`}
        >
          {status?.status === 'active'
            ? `Aktif (${status.daysLeft} hari)`
            : status?.status === 'grace_period'
              ? `Masa Tenggang (${status.graceDaysLeft} hari)`
              : status?.status === 'expired'
                ? 'Kedaluwarsa'
                : 'Belum Aktif'}
        </span>
      </header>

      <div className="max-w-2xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Status / Activation Banner */}
        {!canEdit && (
          <div className="bg-white border-2 border-[#0087FF]/30 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#0087FF] flex items-center justify-center shrink-0">
                <Globe className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-black text-slate-900 text-base">
                  {status?.status === 'expired'
                    ? 'Masa Aktif In-Bio Link Habis Nih'
                    : 'Bikin Halaman In-Bio Link Kece'}
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {status?.status === 'expired'
                    ? 'Tenang, semua link kamu masih kesimpan aman. Perpanjang sekarang biar halaman publiknya muncul lagi.'
                    : 'Kumpulin semua link resmi organisasimu (Instagram, form daftar, donasi, jadwal) di satu halaman kece cuma Rp 10.000/bulan.'}
                </p>
              </div>
            </div>
            <button
              onClick={handleActivateOrRenew}
              disabled={purchasing}
              className="w-full min-h-[44px] py-3 bg-[#0087FF] hover:bg-[#006BD1] disabled:opacity-60 text-white font-semibold text-sm rounded-2xl flex items-center justify-center gap-2"
            >
              {purchasing ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Globe className="w-4 h-4" aria-hidden="true" />}
              <span>Aktifkan / Perpanjang Rp 10.000 / Bulan</span>
            </button>
          </div>
        )}

        {status?.status === 'grace_period' && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                Masa aktif udah habis nih. Masih ada <strong>{status.graceDaysLeft} hari masa tenggang</strong> sebelum link publikmu dimatiin.
              </p>
            </div>
            <button
              onClick={handleActivateOrRenew}
              disabled={purchasing}
              className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl shrink-0"
            >
              Perpanjang
            </button>
          </div>
        )}

        {/* Public Link Box */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Alamat Halaman Publik</p>
            <p className="text-sm font-mono font-bold text-[#0087FF] truncate">{publicUrl}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              Salin
            </button>
            <Link
              href={`/bio/${customSlug || orgSlug}`}
              target="_blank"
              className="px-3 py-2 bg-[#0087FF] hover:bg-[#0077E6] text-white rounded-xl text-xs font-bold flex items-center gap-1"
            >
              Buka <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Editor Form */}
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Slug In-Bio</label>
              <input
                type="text"
                value={customSlug}
                disabled={!canEdit}
                onChange={(e) => setCustomSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-semibold disabled:opacity-60"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Warna Aksen</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={accent}
                  disabled={!canEdit}
                  onChange={(e) => setAccent(e.target.value)}
                  className="h-10 w-12 rounded-lg border border-slate-200 cursor-pointer disabled:opacity-60"
                />
                <input
                  type="text"
                  value={accent}
                  disabled={!canEdit}
                  onChange={(e) => setAccent(e.target.value)}
                  className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">Judul Tampilan</label>
            <input
              type="text"
              value={displayTitle}
              disabled={!canEdit}
              onChange={(e) => setDisplayTitle(e.target.value)}
              placeholder="Nama Organisasi"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold disabled:opacity-60"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">Deskripsi Singkat</label>
            <textarea
              rows={2}
              value={bioDescription}
              disabled={!canEdit}
              onChange={(e) => setBioDescription(e.target.value)}
              placeholder="Deskripsi singkat komunitas / organisasi Anda..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm disabled:opacity-60"
            />
          </div>

          {/* Links */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">Daftar Tautan (maks. 20)</label>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 text-[#0087FF] text-xs font-bold rounded-lg hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Link
                </button>
              )}
            </div>

            {links.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-4 text-center border border-dashed border-slate-200 rounded-2xl">
                Belum ada tautan. Klik &ldquo;Tambah Link&rdquo; untuk menambahkan tautan pertama Anda.
              </p>
            ) : (
              <div className="space-y-2.5">
                {links.map((link, idx) => (
                  <div key={link.id} className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Judul tombol (mis. Pendaftaran Anggota)"
                      value={link.title}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setLinks((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                        )
                      }
                      className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold"
                    />
                    <input
                      type="url"
                      placeholder="https://..."
                      value={link.url}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setLinks((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item))
                        )
                      }
                      className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        aria-label={`Hapus tautan ${link.title || idx + 1}`}
                        onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl self-end sm:self-center"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-2xl cursor-pointer">
            <div>
              <span className="text-xs font-bold text-slate-800 block">Publikasikan Halaman In-Bio</span>
              <span className="text-[11px] text-slate-500">Halaman dapat diakses siapa saja melalui tautan publik di atas.</span>
            </div>
            <input
              type="checkbox"
              checked={isPublished}
              disabled={!canEdit}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="w-5 h-5 accent-[#0087FF]"
            />
          </label>

          {canEdit && (
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-sm rounded-2xl flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan Perubahan In-Bio Link</span>
            </button>
          )}
        </form>
      </div>
    </div>
  )
}

