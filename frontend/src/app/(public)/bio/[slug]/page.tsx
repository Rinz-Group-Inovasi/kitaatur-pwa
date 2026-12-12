'use client'
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { ExternalLink, Globe, AlertCircle } from 'lucide-react'
import { api } from '@/lib/api'

interface PublicBioPayload {
  organization: { name: string; slug: string; logo_url: string | null }
  bio: {
    custom_slug: string
    display_title: string
    bio_description: string | null
    links: Array<{ id: string; title: string; url: string }>
    theme_config: { accent?: string; style?: string }
  }
}

export default function PublicInBioPage() {
  const params = useParams()
  const slug = params.slug as string

  const [data, setData] = useState<PublicBioPayload | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!slug) return
    api
      .get(`/in-bio/public/${slug}`)
      .then((res) => setData(res.data))
      .catch((err) => {
        setErrorMsg(err?.response?.data?.error || 'Halaman In-Bio Link tidak ditemukan atau sedang nonaktif.')
      })
      .finally(() => setLoading(false))
  }, [slug])

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4 animate-pulse">
          <div className="w-20 h-20 rounded-full bg-slate-200 mx-auto" />
          <div className="h-6 w-48 bg-slate-200 rounded-lg mx-auto" />
          <div className="h-14 bg-white rounded-2xl border border-slate-200" />
          <div className="h-14 bg-white rounded-2xl border border-slate-200" />
        </div>
      </div>
    )
  }

  if (errorMsg || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-sm w-full bg-white border border-slate-200 rounded-3xl p-8 shadow-sm space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="font-bold text-slate-900 text-lg">Halaman Tidak Tersedia</h1>
          <p className="text-xs text-slate-500 leading-relaxed">{errorMsg}</p>
          <Link
            href="/"
            className="inline-block px-5 py-2.5 bg-[#0087FF] text-white text-xs font-bold rounded-xl"
          >
            Kembali ke KitaAtur
          </Link>
        </div>
      </div>
    )
  }

  const accent = data.bio.theme_config?.accent || '#0087FF'

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-between px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div
            className="w-24 h-24 rounded-3xl mx-auto overflow-hidden shadow-lg border-4 border-white flex items-center justify-center text-white font-black text-3xl"
            style={{ backgroundColor: accent }}
          >
            {data.organization.logo_url ? (
              <img
                src={data.organization.logo_url}
                alt={data.bio.display_title}
                className="w-full h-full object-cover"
              />
            ) : (
              data.bio.display_title.charAt(0).toUpperCase()
            )}
          </div>

          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">{data.bio.display_title}</h1>
            {data.bio.bio_description && (
              <p className="text-sm text-slate-500 mt-1.5 leading-relaxed max-w-xs mx-auto">
                {data.bio.bio_description}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-3">
          {data.bio.links.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-400">
              Belum ada tautan yang ditambahkan.
            </div>
          ) : (
            data.bio.links.map((link) => (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between w-full px-5 py-4 bg-white border border-slate-200 hover:border-slate-300 rounded-2xl shadow-2xs hover:shadow-md transition-all active:scale-[0.99]"
              >
                <span className="font-bold text-slate-800 text-sm truncate pr-3">{link.title}</span>
                <ExternalLink
                  className="w-4 h-4 shrink-0 text-slate-400 group-hover:translate-x-0.5 transition-transform"
                  style={{ color: accent }}
                />
              </a>
            ))
          )}
        </div>
      </div>

      <footer className="pt-12">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-slate-600"
        >
          <Globe className="w-3.5 h-3.5" /> Powered by KitaAtur
        </Link>
      </footer>
    </div>
  )
}

