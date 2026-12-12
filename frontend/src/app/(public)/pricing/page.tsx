'use client'
import Link from 'next/link'
import { Check, ArrowLeft, Users, HardDrive, Network, Globe } from 'lucide-react'

const ADDONS = [
  {
    name: 'Ekstra Member',
    price: 'Rp 20.000',
    unit: 'buat +10 slot member',
    cycle: 'Sekali bayar, awet selamanya',
    desc: 'Anggota makin rame? Tambah slot kapan aja tanpa perlu langganan bulanan.',
    icon: Users,
    accent: 'bg-blue-50 text-[#0087FF]'
  },
  {
    name: 'Ekstra Penyimpanan',
    price: 'Rp 20.000',
    unit: 'buat +250 MB ruang ekstra',
    cycle: 'Sekali bayar, awet selamanya',
    desc: 'Biar foto nota, arsip surat, inventaris, dan data presensi muat lebih lega.',
    icon: HardDrive,
    accent: 'bg-emerald-50 text-emerald-600'
  },
  {
    name: 'Ekstra Fam Link',
    price: 'Rp 20.000',
    unit: 'buat +3 slot Fam Link',
    cycle: 'Sekali bayar, awet selamanya',
    desc: 'Sambungin makin banyak organisasi cabang ke satu induk dengan penyimpanan bareng.',
    icon: Network,
    accent: 'bg-slate-100 text-slate-700'
  },
  {
    name: 'In-Bio Link Khusus',
    price: 'Rp 10.000',
    unit: 'per bulan',
    cycle: 'Bulanan (+7 hari masa tenggang)',
    desc: 'Bikin halaman profil kece buat kumpulan link resmi organisasimu di kitaatur.com/bio/slug-kamu.',
    icon: Globe,
    accent: 'bg-amber-50 text-amber-600'
  }
]

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-6 md:p-12 flex flex-col justify-between">
      <header className="max-w-6xl mx-auto w-full mb-10 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900 font-medium transition-colors min-h-[44px]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Kembali ke Beranda
        </Link>
        <Link href="/" className="inline-flex items-center gap-2">
          <img src="/logo.png" alt="KitaAtur" width={28} height={28} className="w-7 h-7 object-contain" />
          <span className="font-bold text-slate-900 text-sm">KitaAtur</span>
        </Link>
      </header>

      <main className="max-w-6xl mx-auto w-full flex-grow space-y-14">
        {/* Heading */}
        <section className="max-w-2xl space-y-3">
          <h1 className="text-3xl md:text-4xl font-bold text-slate-900 tracking-tight leading-tight">
            Semua fitur inti gratis Rp 0. Bayar cuma pas butuh ekstra.
          </h1>
          <p className="text-slate-600 text-sm md:text-base leading-relaxed">
            Gak ada lagi langganan wajib tiap bulan buat mulai organisasi. Tiap workspace langsung dapet kuota dasar gratis, lalu tinggal top-up add-on kalau butuh lebih.
          </p>
        </section>

        {/* Freemium Core Panel (asymmetric focal panel) */}
        <section className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 md:p-10 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-semibold text-[#0087FF]">Paket Dasar Freemium</p>
            <h2 className="text-2xl font-bold text-slate-900">KitaAtur Gratis Selamanya</h2>
            <div className="flex items-baseline gap-1.5">
              <span className="text-4xl font-bold text-[#0087FF]">Rp 0</span>
              <span className="text-slate-500 font-medium text-sm">/ selamanya</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Kamu bisa bikin sampai 2 workspace organisasi gratis sebagai Ketua/Pembuat, dan bebas gabung ke workspace lain tanpa batas.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                href="/register"
                className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 bg-[#0087FF] hover:bg-[#006BD1] text-white font-semibold text-sm rounded-xl transition-colors"
              >
                Yuk, Daftar Gratis
              </Link>
              <Link
                href="/upgrade"
                className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-sm rounded-xl transition-colors"
              >
                Atur Add-on Workspace
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              'Manajemen Presensi (QR, GPS, NFC, Jadwal)',
              'Pencatatan Keuangan, Kas & Iuran Otomatis',
              'Inventaris Barang & Peminjaman',
              'Laporan Kegiatan & Notulen Rapat',
              'Pengelolaan Arsip Surat Masuk/Keluar',
              'Kuota Dasar: Maks. 30 Member (tamu QR tidak dihitung)',
              'Kuota Dasar: Maks. 50 MB Penyimpanan (CDN + data)',
              'Kuota Dasar: Maks. 3 Fam Link (Cabang)'
            ].map((feature, idx) => (
              <div key={idx} className="flex items-start gap-2.5 bg-slate-50 border border-slate-200/70 rounded-xl p-3">
                <Check className="w-4 h-4 text-[#0087FF] shrink-0 mt-0.5" aria-hidden="true" />
                <span className="text-xs font-medium text-slate-700 leading-relaxed">{feature}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Add-ons Catalog (2x2 clean grid, varied rhythm from asymmetric hero panel) */}
        <section className="space-y-5">
          <div className="max-w-xl">
            <h2 className="text-xl font-bold text-slate-900">Add-on Ekspansi Kapasitas (Pay-As-You-Go)</h2>
            <p className="text-sm text-slate-600 mt-1">
              Pembayaran QRIS instan via KitaPay. Tiga add-on kapasitas bersifat permanen untuk workspace tujuan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ADDONS.map((addon) => {
              const Icon = addon.icon
              return (
                <div
                  key={addon.name}
                  className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5"
                >
                  <div className="flex items-start gap-4">
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${addon.accent}`}>
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-bold text-slate-900 text-base">{addon.name}</h3>
                        <span className="text-lg font-bold text-slate-900">{addon.price}</span>
                      </div>
                      <p className="text-xs font-semibold text-[#0087FF]">
                        {addon.unit} ({addon.cycle})
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">{addon.desc}</p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex justify-end">
                    <Link
                      href="/upgrade"
                      className="min-h-[40px] inline-flex items-center justify-center px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition-colors"
                    >
                      Pilih di Pengaturan Workspace
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </main>

      <footer className="max-w-6xl mx-auto w-full text-xs text-slate-500 pt-12 border-t border-slate-200/80 mt-12 flex flex-col sm:flex-row justify-between gap-2">
        <span>Harga dasar belum termasuk PPN 11% dan biaya layanan pembayaran KitaPay sesuai ketentuan.</span>
        <div className="flex items-center gap-4">
          <Link href="/terms" className="hover:text-slate-900">Syarat & Ketentuan</Link>
          <Link href="/privacy" className="hover:text-slate-900">Kebijakan Privasi</Link>
        </div>
      </footer>
    </div>
  )
}
