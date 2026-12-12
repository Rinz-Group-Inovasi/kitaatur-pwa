'use client'
import React, { useState, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { ImageSquare, CircleNotch, X, CloudArrowUp } from '@phosphor-icons/react'
import { detectOrgSlugFromPath, uploadWorkspaceFile } from '@/lib/storage-upload'

interface CustomUploadProps {
  onUpload: (url: string) => void
  label?: string
  preset?: string
  className?: string
  isCircular?: boolean // Untuk foto profil (bulat)
  orgSlug?: string
  module?: string
}

export function CustomUpload({
  onUpload,
  label = 'Unggah Gambar',
  preset = 'appweb',
  className = '',
  isCircular = false,
  orgSlug,
  module = 'general'
}: CustomUploadProps) {
  const pathname = usePathname()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const resolvedOrgSlug = orgSlug ?? detectOrgSlugFromPath(pathname)

  const uploadFile = async (file: File) => {
    if (!file) return
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      setError('Harap unggah file gambar atau PDF')
      return
    }

    setLoading(true)
    setError('')

    try {
      const result = await uploadWorkspaceFile(file, {
        orgSlug: resolvedOrgSlug,
        module,
        preset
      })
      onUpload(result.secureUrl)
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Gagal mengunggah file'
      setError(msg)
    } finally {
      setLoading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault()
    if (e.target.files && e.target.files[0]) {
      uploadFile(e.target.files[0])
    }
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      uploadFile(e.dataTransfer.files[0])
    }
  }

  const handleDrag = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }

  if (isCircular) {
    return (
      <div className={`relative ${className}`}>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={loading}
          className="absolute bottom-0 right-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center shadow-lg hover:bg-blue-700 transition-colors disabled:opacity-70 z-10"
        >
          {loading ? <CircleNotch className="w-4 h-4 animate-spin" /> : <ImageSquare size={16} weight="bold" />}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          onChange={handleChange}
          className="hidden"
        />
        {error && (
          <div className="absolute top-full mt-2 w-max max-w-[220px] left-1/2 -translate-x-1/2 text-xs text-rose-600 font-medium bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg shadow-sm z-20">
            {error}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={`w-full ${className}`}>
      <div
        className={`relative flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-2xl transition-colors ${
          dragActive
            ? 'border-blue-500 bg-blue-50/50'
            : error
              ? 'border-rose-300 bg-rose-50'
              : 'border-slate-300 hover:border-blue-400 bg-slate-50 hover:bg-slate-100/50'
        }`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*,application/pdf"
          onChange={handleChange}
          className="hidden"
        />

        {loading ? (
          <div className="flex flex-col items-center gap-3">
            <CircleNotch className="w-8 h-8 text-blue-500 animate-spin" />
            <span className="text-sm font-medium text-slate-500">Memeriksa kuota & mengunggah...</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 cursor-pointer">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center ${error ? 'bg-rose-100 text-rose-500' : 'bg-blue-100 text-blue-600'}`}>
              <CloudArrowUp size={24} weight="duotone" />
            </div>
            <div className="text-center">
              <span className={`text-sm font-bold ${error ? 'text-rose-600' : 'text-slate-700'}`}>
                {label}
              </span>
              <p className="text-xs text-slate-500 mt-1">
                Klik atau seret file ke sini (maks. 10MB)
              </p>
            </div>
          </div>
        )}
      </div>

      {error && (
        <p className="text-xs font-semibold text-rose-600 mt-2 flex items-center gap-1">
          <X className="w-3.5 h-3.5 shrink-0" /> {error}
        </p>
      )}
    </div>
  )
}
