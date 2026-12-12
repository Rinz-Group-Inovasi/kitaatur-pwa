'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Building2 } from 'lucide-react'
import { api } from '@/lib/api'
import { WorkspaceQuotaSection } from '@/components/billing/WorkspaceQuotaSection'

interface MyOrgItem {
  id: string
  name: string
  slug: string
  role: string
}

export default function UpgradePage() {
  const [orgs, setOrgs] = useState<MyOrgItem[]>([])
  const [selectedSlug, setSelectedSlug] = useState<string>('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .get('/org/me/list')
      .then((res) => {
        const list: MyOrgItem[] = (res.data || []).map((item: any) => ({
          id: item.organization?.id || item.id,
          name: item.organization?.name || item.name,
          slug: item.organization?.slug || item.slug,
          role: item.role || 'member'
        }))
        setOrgs(list)
        if (list.length > 0) {
          const manageable = list.find((o) => ['head', 'vice_head', 'bendahara'].includes(o.role))
          setSelectedSlug((manageable || list[0]).slug)
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const activeOrg = orgs.find((o) => o.slug === selectedSlug)
  const canPurchase = activeOrg ? ['head', 'vice_head', 'bendahara'].includes(activeOrg.role) : false

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col p-6 md:p-10">
      <div className="max-w-4xl mx-auto w-full mb-6 pt-2">
        <Link
          href={selectedSlug ? `/org/${selectedSlug}/dashboard` : '/personal/dashboard'}
          className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-900 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Dashboard
        </Link>
      </div>

      <div className="max-w-4xl mx-auto w-full space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
            Kuota & Add-on Workspace
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
            Semua fitur inti KitaAtur gratis Rp 0 selamanya. Pilih workspace di bawah buat cek sisa kuota atau top-up slot Member, Penyimpanan, Fam Link, dan In-Bio Link.
          </p>
        </div>

        {loading ? (
          <div className="h-40 bg-white rounded-2xl border border-slate-200 animate-pulse" />
        ) : orgs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#0087FF] flex items-center justify-center mx-auto">
              <Building2 className="w-7 h-7" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-lg">Belum Punya Workspace Nih</h2>
              <p className="text-sm text-slate-500 mt-1">
                Yuk bikin workspace pertamamu gratis Rp 0, langsung dapet 30 member, 50 MB storage, dan 3 Fam Link.
              </p>
            </div>
            <Link
              href="/org/create"
              className="inline-flex items-center justify-center px-5 py-3 bg-[#0087FF] hover:bg-[#0077E6] text-white font-bold text-sm rounded-xl"
            >
              Yuk, Bikin Workspace Gratis
            </Link>
          </div>
        ) : (
          <>
            {/* Workspace Selector */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm font-bold text-slate-800">
                <Building2 className="w-4 h-4 text-[#0087FF]" />
                <span>Workspace Target</span>
              </div>
              <select
                value={selectedSlug}
                onChange={(e) => setSelectedSlug(e.target.value)}
                className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0087FF]"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.slug}>
                    {o.name} ({o.role})
                  </option>
                ))}
              </select>
            </div>

            {selectedSlug && <WorkspaceQuotaSection orgSlug={selectedSlug} canPurchase={canPurchase} />}
          </>
        )}
      </div>
    </div>
  )
}
