'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { api, supabase } from '@/lib/api'
import { CustomUpload } from '@/components/ui/CustomUpload'
import toast from 'react-hot-toast'
import { Loader2 } from 'lucide-react'

export default function OnboardingPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [fullName, setFullName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')

  useEffect(() => {
    checkProfile()
  }, [])

  const checkProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }
      
      const res = await api.get('/personal/profile')
      const profile = res.data
      
      // If profile already has full_name, no need to onboard
      if (profile?.full_name) {
        router.push('/personal/dashboard')
      } else {
        setLoading(false)
      }
    } catch (e) {
      console.error('Error checking profile:', e)
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fullName.trim()) {
      toast.error('Isi nama lengkapmu dulu ya.')
      return
    }

    setSaving(true)
    try {
      await api.patch('/personal/profile', {
        full_name: fullName,
        avatar_url: avatarUrl || null
      })
      toast.success('Sip, profilmu udah kesimpan!')
      router.push('/personal/dashboard')
    } catch (error) {
      console.error('Error saving profile:', error)
      toast.error('Waduh, gagal nyimpan profil. Coba lagi bentar ya.')
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-xl shadow-blue-500/5 animate-pulse space-y-6">
          <div className="text-center space-y-3">
            <div className="w-16 h-16 bg-slate-200 rounded-2xl mx-auto" />
            <div className="h-6 w-48 bg-slate-200 rounded-lg mx-auto" />
            <div className="h-4 w-64 bg-slate-100 rounded-md mx-auto" />
          </div>
          <div className="space-y-4 pt-4">
            <div className="h-12 bg-slate-100 rounded-xl w-full" />
            <div className="h-12 bg-slate-100 rounded-xl w-full" />
            <div className="h-12 bg-slate-200 rounded-xl w-full mt-6" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-xl shadow-blue-500/5">
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-[#0087FF] rounded-2xl flex items-center justify-center mx-auto mb-4 text-white font-bold text-2xl shadow-lg shadow-blue-500/30">
            K
          </div>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight">Kenalan Dulu Yuk!</h1>
          <p className="text-slate-500 text-sm mt-2">Isi nama dan fotomu dulu biar pengurus lain gampang ngenalin kamu.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="flex flex-col items-center">
            <p className="text-sm font-semibold text-slate-700 mb-3">Foto Profil (Opsional)</p>
            <CustomUpload
              onUpload={setAvatarUrl}
              preset="appweb"
              isCircular={true}
              className="w-24 h-24"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Nama Lengkap</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
              placeholder="Tulis nama lengkapmu di sini"
              required
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-4 bg-[#0087FF] hover:bg-[#0077E6] disabled:bg-slate-300 text-white font-bold rounded-2xl shadow-lg shadow-blue-500/30 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
          >
            {saving ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              "Simpan & Lanjut"
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
