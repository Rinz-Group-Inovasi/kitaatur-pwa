import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Syarat & Ketentuan Layanan',
  description: 'Syarat dan ketentuan penggunaan platform KitaAtur, layanan kas QRIS KitaPay, kuota workspace, serta hak dan kewajiban pengguna.',
  alternates: { canonical: '/terms' },
}

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children
}

