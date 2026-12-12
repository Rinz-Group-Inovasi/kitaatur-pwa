import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Masuk ke Akun Anda',
  description: 'Masuk ke dasbor KitaAtur untuk mengelola presensi QR, uang kas organisasi, dan jadwal kegiatan dalam satu tempat.',
  alternates: { canonical: '/login' },
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children
}

