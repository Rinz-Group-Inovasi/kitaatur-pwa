import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Changelog & Pembaruan',
  description: 'Catatan rilis, pembaruan fitur, peningkatan performa, dan perbaikan terbaru di platform KitaAtur.',
  alternates: { canonical: '/changelog' },
}

export default function ChangelogLayout({ children }: { children: React.ReactNode }) {
  return children
}

