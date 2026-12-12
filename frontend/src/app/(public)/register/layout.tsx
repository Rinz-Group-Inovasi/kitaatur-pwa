import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Daftar Akun Gratis',
  description: 'Buat akun KitaAtur gratis Rp 0 dalam hitungan detik. Kelola organisasi, presensi QR, dan kas QRIS tanpa biaya bulanan.',
  alternates: { canonical: '/register' },
}

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children
}

