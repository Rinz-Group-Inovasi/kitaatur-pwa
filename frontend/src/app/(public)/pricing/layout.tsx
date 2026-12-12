import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Harga & Add-on Workspace',
  description: 'Semua fitur inti KitaAtur gratis Rp 0 selamanya dengan kuota awal 30 member, 50 MB penyimpanan, dan 3 Fam Link. Tambah add-on hanya saat butuh.',
  alternates: { canonical: '/pricing' },
}

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return children
}

