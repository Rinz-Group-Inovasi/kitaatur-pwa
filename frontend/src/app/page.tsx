'use client'
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { 
  QrCode, 
  Wallet, 
  Users, 
  ArrowRight, 
  CheckCircle2, 
  Menu,
  X,
  ShieldCheck,
  TrendingUp,
  Globe2,
  ClipboardCheck,
  Download,
  Smartphone,
  Monitor,
  Instagram,
  ChevronDown,
  MessageCircle,
  HardDrive,
  Network,
  Globe,
  Building2,
  Check
} from "lucide-react";

import { createClient } from '@/lib/supabase/client'

const SCHOOL_ECOSYSTEM_ORGS = [
  {
    name: 'OSIS SMAN 2 Babelan',
    logo: 'https://res.cloudinary.com/djkkckmig/image/upload/v1795607814/tlcygmzliezvv7qfqt7h.png'
  },
  {
    name: 'ASADEKA SMAN 2 Babelan',
    logo: 'https://res.cloudinary.com/djkkckmig/image/upload/v1792671378/lbqapfaecvfdatgeqhb0.jpg'
  },
  {
    name: 'KIR SMAN 2 Babelan',
    logo: 'https://res.cloudinary.com/djkkckmig/image/upload/v1792756598/vtbzeeoax4fsqnciqfzq.jpg'
  },
  {
    name: 'Language Club SMAN 2 Babelan',
    logo: 'https://res.cloudinary.com/djkkckmig/image/upload/v1792675703/tw18dckf6adqp8vqk9an.png'
  },
  {
    name: 'Pencak Silat SMAN 2 Babelan',
    logo: 'https://res.cloudinary.com/djkkckmig/image/upload/v1792809900/lmubo9pqhd37uwjc78fe.png'
  },
  {
    name: 'ROHIS SMAN 2 Babelan',
    logo: 'https://res.cloudinary.com/djkkckmig/image/upload/v1792659289/n2p6kersw3oxwnp0xsga.png'
  },
  {
    name: 'SINTESA SMAN 2 Babelan',
    logo: 'https://res.cloudinary.com/djkkckmig/image/upload/v1792035608/hveikqz0qotibiivpvy3.jpg'
  }
];

function AnimatedCounter({ target, suffix = '+' }: { target: number; suffix?: string }) {
  const [count, setCount] = useState(0);
  const [started, setStarted] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setStarted(true);
        } else {
          setStarted(false);
          setCount(0);
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!started) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setCount(target);
      return;
    }

    const duration = 1600;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 4);
      setCount(Math.round(target * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [started, target]);

  return (
    <span ref={ref} className="tabular-nums">
      {count.toLocaleString('id-ID')}
      {suffix}
    </span>
  );
}

const LANDING_ADDONS = [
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
];

export default function Home() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [mockupFlipped, setMockupFlipped] = useState(false);
  const [isMockupHovered, setIsMockupHovered] = useState(false);

  // Auto flip hero mockups back and forth continuously
  useEffect(() => {
    if (isMockupHovered) return;
    const interval = setInterval(() => {
      setMockupFlipped((prev) => !prev);
    }, 3800);
    return () => clearInterval(interval);
  }, [isMockupHovered]);

  const faqs = [
    {
      q: "Beneran gratis nih pakai KitaAtur?",
      a: "Beneran! Semua fitur inti organisasi (presensi QR, buku kas & iuran, inventaris barang, laporan kegiatan, sampai arsip surat) kebuka penuh Rp 0. Tiap workspace langsung dapet kuota dasar 30 member (daftar siswa/tamu QR gak dihitung), 50 MB penyimpanan, dan 3 Fam Link. Satu akun bisa bikin sampai 2 workspace gratis sebagai Ketua/Pembuat, dan bebas gabung ke workspace lain."
    },
    {
      q: "Kalau kuota member, penyimpanan, atau Fam Link habis, gimana?",
      a: "Santai, gak perlu langganan bulanan yang bikin kantong bolong. Tinggal top-up add-on sesuai butuh lewat QRIS KitaPay: Rp 20.000 buat +10 slot member, Rp 20.000 buat +250 MB penyimpanan, atau Rp 20.000 buat +3 slot Fam Link. Sekali bayar, aktif selamanya buat workspacemu. Khusus In-Bio Link biayanya Rp 10.000/bulan plus 7 hari masa tenggang."
    },
    {
      q: "Gimana cara bayar kas pakai QRIS dan cairin dananya?",
      a: "Anggota tinggal scan QRIS langsung di dalam aplikasi KitaAtur, jadi gak perlu kirim-kirim screenshot bukti transfer lagi. Uang kas masuk 100% utuh ke kas organisasi dan langsung kecatat otomatis. Setelah dana lewat settlement (H+1 jam 12.00 WIB), Bendahara bisa langsung tarik dana Rp 0 (gratis biaya admin) ke Bank Jago, SeaBank, DANA, atau GoPay pas hari kerja Senin-Jumat, 09.00-20.00 WIB."
    },
    {
      q: "Presensi QR-nya gampang gak dipakainya?",
      a: "Gampang banget! Tiap anggota punya kode QR unik. Biar akurat dan bebas titip absen, pemindaian cuma bisa dilakukan pengurus yang berwenang (Ketua, Sekretaris, atau Panitia) langsung dari kamera HP, dan kehadiran langsung kecatat real-time."
    },
    {
      q: "Ada aplikasi buat HP Android dan Laptop juga?",
      a: "Ada dong! Selain bisa dibuka langsung dari browser, KitaAtur juga punya aplikasi Android (.apk) buat scan presensi sat-set di lapangan, plus aplikasi desktop Windows (.exe) biar bendahara dan ketua makin nyaman ngatur kas di layar gede."
    },
    {
      q: "Data keuangan dan presensi organisasi aman gak?",
      a: "Aman banget. Semua data kas, presensi, dan arsip surat dilindungi enkripsi AES-256 bit standar perbankan, lengkap dengan isolasi multi-tenant dan backup otomatis biar data organisasimu selalu terjaga."
    }
  ];

  // Auto-redirect logged-in users directly to /app
  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user }, error }) => {
      if (user) {
        window.location.href = '/app'
      } else if (error) {
        supabase.auth.signOut({ scope: 'local' }).catch(() => {})
      }
    })
  }, [])

  // Fallback for auth redirect
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search)
      if (searchParams.has('code')) {
        window.location.href = `/auth/callback${window.location.search}`
      }
    }
  }, [])

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 font-sans selection:bg-blue-200 selection:text-blue-900 overflow-x-hidden">
      
      {/* Navbar */}
      <header className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
        scrolled 
          ? 'bg-white/80 backdrop-blur-md border-b border-slate-200/50 shadow-sm py-3' 
          : 'bg-transparent py-5'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex justify-between items-center">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center p-1.5 transition-transform group-hover:scale-105 border border-slate-100">
              <img src="/logo.png" alt="KitaAtur" className="w-full h-full object-contain" />
            </div>
            <span className="text-xl font-extrabold tracking-tight text-slate-900">KitaAtur</span>
          </Link>
          
          <nav className="hidden md:flex items-center gap-8">
            <Link href="#fitur" className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors">Fitur Utama</Link>
            <Link href="#kas-digital" className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors">Kas QRIS</Link>
            <Link href="#harga" className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors">Harga & Add-on</Link>
            <Link href="#unduh" className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors">Unduh</Link>
            <Link href="#faq" className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors">FAQ</Link>
          </nav>

          <div className="hidden md:flex items-center gap-4">
            <Link href="/login" className="text-sm font-bold text-slate-700 hover:text-blue-600 transition-colors px-4 py-2">
              Masuk
            </Link>
            <Link href="/register" className="bg-[#0087FF] hover:bg-[#0077E6] text-white text-sm font-bold px-5 py-2.5 rounded-full shadow-lg shadow-blue-600/20 transition-all hover:scale-105 active:scale-95">
              Mulai Gratis
            </Link>
          </div>

          <button 
            type="button"
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </header>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 bg-white pt-24 px-4 pb-6 md:hidden flex flex-col justify-between animate-in slide-in-from-top-4 duration-200">
          <div className="flex flex-col gap-6 text-center">
            <Link href="#fitur" onClick={() => setMobileMenuOpen(false)} className="text-lg font-bold text-slate-800">Fitur Utama</Link>
            <Link href="#kas-digital" onClick={() => setMobileMenuOpen(false)} className="text-lg font-bold text-slate-800">Kas QRIS</Link>
            <Link href="#harga" onClick={() => setMobileMenuOpen(false)} className="text-lg font-bold text-slate-800">Harga & Add-on</Link>
            <Link href="#unduh" onClick={() => setMobileMenuOpen(false)} className="text-lg font-bold text-slate-800">Unduh</Link>
            <Link href="#faq" onClick={() => setMobileMenuOpen(false)} className="text-lg font-bold text-slate-800">FAQ</Link>
          </div>
          <div className="flex flex-col gap-3 mt-8">
            <Link href="/login" className="w-full text-center bg-slate-100 text-slate-800 font-bold py-3.5 rounded-xl">Masuk</Link>
            <Link href="/register" className="w-full text-center bg-[#0087FF] text-white font-bold py-3.5 rounded-xl shadow-lg shadow-blue-600/20">Mulai Gratis</Link>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="relative pt-32 pb-20 md:pt-40 md:pb-28 overflow-hidden">
        {/* Background decorations */}
        <div className="absolute top-0 inset-x-0 h-full w-full bg-slate-50 -z-10" />
        <div className="absolute top-20 right-0 w-[500px] h-[500px] bg-blue-100/60 rounded-full blur-3xl -z-10 translate-x-1/2" />
        <div className="absolute bottom-0 left-0 w-[600px] h-[600px] bg-emerald-50/80 rounded-full blur-3xl -z-10 -translate-x-1/3 translate-y-1/3" />
        
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          <h1 className="text-4xl sm:text-5xl md:text-7xl font-black text-slate-900 tracking-tight leading-[1.1] mb-6 animate-in fade-in slide-in-from-bottom-4 duration-700 delay-100 max-w-4xl mx-auto">
            Urus Organisasi <br className="hidden md:block" />
            <span className="text-shine-glass">Jadi Lebih Sat-Set & Beres</span>
          </h1>
          
          <p className="text-base sm:text-lg md:text-xl text-slate-600 mb-10 max-w-2xl mx-auto font-medium animate-in fade-in slide-in-from-bottom-4 duration-700 delay-200">
            Semua fitur inti gratis Rp 0. Dari presensi QR, bayar kas via QRIS di aplikasi, inventaris barang, sampai arsip surat, semua beres di satu tempat tanpa drama kertas.
          </p>
          
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 animate-in fade-in slide-in-from-bottom-4 duration-700 delay-300">
            <Link href="/register" className="w-full sm:w-auto bg-[#0087FF] hover:bg-[#0077E6] text-white text-base font-bold px-8 py-4 rounded-full shadow-xl shadow-blue-600/20 transition-all hover:-translate-y-1 group flex items-center justify-center gap-2">
              Yuk, Mulai Gratis
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link href="#fitur" className="w-full sm:w-auto bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-base font-bold px-8 py-4 rounded-full transition-all hover:-translate-y-1">
              Kepoin Fiturnya
            </Link>
          </div>

          {/* Hero Image/Mockup with Smooth Flip / Swap Animation */}
          <div 
            className="mt-16 md:mt-24 relative mx-auto max-w-6xl animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-500 flex justify-center items-center h-[500px] md:h-[700px] mb-12 select-none"
            onMouseEnter={() => setIsMockupHovered(true)}
            onMouseLeave={() => setIsMockupHovered(false)}
          >
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full flex justify-center items-center">
              
              {/* Mockup 1: Dasbor Utama */}
              <div 
                onClick={() => setMockupFlipped(!mockupFlipped)}
                className={`absolute left-1/2 cursor-pointer transition-all duration-1000 ease-[cubic-bezier(0.4,0,0.2,1)] w-56 md:w-[380px] ${
                  !mockupFlipped
                    ? '-translate-x-[35%] md:-translate-x-[28%] top-[-5%] md:-top-4 rotate-[6deg] scale-100 md:scale-105 z-20 opacity-100 drop-shadow-[0_25px_35px_rgba(0,0,0,0.22)]'
                    : '-translate-x-[65%] md:-translate-x-[62%] top-[10%] md:top-12 rotate-[-8deg] scale-[0.88] md:scale-[0.85] z-10 opacity-85 brightness-[0.96] drop-shadow-[0_15px_20px_rgba(0,0,0,0.15)]'
                }`}
                title="Klik untuk menukar tampilan mockup"
              >
                <img 
                  src="/images/mockups/KitaAturMockNew (5).png" 
                  alt="KitaAtur Dasbor Utama" 
                  className="w-full h-auto pointer-events-none transition-transform duration-500 hover:scale-[1.02]" 
                />
              </div>
              
              {/* Mockup 2: Kartu Presensi Digital QR */}
              <div 
                onClick={() => setMockupFlipped(!mockupFlipped)}
                className={`absolute left-1/2 cursor-pointer transition-all duration-1000 ease-[cubic-bezier(0.4,0,0.2,1)] w-56 md:w-[380px] ${
                  mockupFlipped
                    ? '-translate-x-[35%] md:-translate-x-[28%] top-[-5%] md:-top-4 rotate-[6deg] scale-100 md:scale-105 z-20 opacity-100 drop-shadow-[0_25px_35px_rgba(0,0,0,0.22)]'
                    : '-translate-x-[65%] md:-translate-x-[62%] top-[10%] md:top-12 rotate-[-8deg] scale-[0.88] md:scale-[0.85] z-10 opacity-85 brightness-[0.96] drop-shadow-[0_15px_20px_rgba(0,0,0,0.15)]'
                }`}
                title="Klik untuk menukar tampilan mockup"
              >
                <img 
                  src="/images/mockups/KitaAturMockNew (6).png" 
                  alt="KitaAtur Kartu Presensi Digital" 
                  className="w-full h-auto pointer-events-none transition-transform duration-500 hover:scale-[1.02]" 
                />
              </div>

              {/* Floating UI Elements */}
              <div className="absolute top-1/4 left-[5%] md:left-4 bg-white/95 backdrop-blur-md p-4 rounded-2xl shadow-2xl border border-slate-100/50 hidden md:block animate-bounce z-30" style={{animationDuration: '3s'}}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                    <ClipboardCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase">Presensi Berhasil</p>
                    <p className="font-bold text-slate-900">+1 Kehadiran</p>
                  </div>
                </div>
              </div>

              <div className="absolute bottom-1/4 right-[5%] md:right-4 bg-white/95 backdrop-blur-md p-4 rounded-2xl shadow-2xl border border-slate-100/50 hidden md:block animate-bounce z-30" style={{animationDuration: '4s'}}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase">Kas Organisasi</p>
                    <p className="font-bold text-slate-900">Rp 1.004.000</p>
                  </div>
                </div>
              </div>

              {/* Interactive Flip Dots */}
              <div className="absolute -bottom-6 md:-bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-2 z-30 bg-white/80 backdrop-blur-sm px-3 py-1.5 rounded-full border border-slate-200/60 shadow-xs">
                <button
                  type="button"
                  onClick={() => setMockupFlipped(false)}
                  className={`h-2 rounded-full transition-all duration-500 ${
                    !mockupFlipped ? 'w-6 bg-[#0087FF]' : 'w-2 bg-slate-300 hover:bg-slate-400'
                  }`}
                  aria-label="Tampilkan Dasbor Utama"
                />
                <button
                  type="button"
                  onClick={() => setMockupFlipped(true)}
                  className={`h-2 rounded-full transition-all duration-500 ${
                    mockupFlipped ? 'w-6 bg-[#0087FF]' : 'w-2 bg-slate-300 hover:bg-slate-400'
                  }`}
                  aria-label="Tampilkan Kartu Presensi Digital"
                />
              </div>

            </div>
          </div>
        </div>
      </section>

      {/* Social Proof: Real Traction & Partner Ecosystem */}
      <section className="py-14 bg-white border-y border-slate-100 overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          {/* Traction Stats with Count-Up Animation */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl mx-auto">
            {[
              { target: 30, label: 'Organisasi & Ekskul Aktif' },
              { target: 680, label: 'Anggota Terdaftar' },
              { target: 1300, label: 'Presensi Digital Tercatat' },
              { target: 380, label: 'Mutasi Kas Tercatat' }
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-slate-50 border border-slate-200/80 hover:border-blue-200 hover:-translate-y-1 transition-all duration-300 rounded-2xl p-4 sm:p-5 text-center shadow-2xs hover:shadow-sm"
              >
                <p className="text-2xl sm:text-3xl font-black text-[#0087FF] tracking-tight">
                  <AnimatedCounter target={stat.target} />
                </p>
                <p className="text-xs font-semibold text-slate-600 mt-1">{stat.label}</p>
              </div>
            ))}
          </div>

          {/* Partner School & Animated Marquee of Real School Workspaces with Logos */}
          <div className="text-center space-y-5">
            <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-400">
              Dipakai Sekolah & Ekskul Beneran
            </p>

            <div className="flex flex-wrap items-center justify-center gap-6">
              <div className="flex items-center gap-4 px-6 py-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-blue-200 hover:-translate-y-0.5 transition-all duration-300 shadow-sm">
                <div className="w-12 h-12 relative flex items-center justify-center shrink-0">
                  <img 
                    src="/images/partners/sman2babelan.png" 
                    alt="SMA Negeri 2 Babelan" 
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="text-left">
                  <h4 className="text-sm font-extrabold text-slate-900 leading-tight">SMA Negeri 2 Babelan</h4>
                  <p className="text-xs text-slate-500 font-medium">Kabupaten Bekasi • Presensi Digital & Kas Ekskul</p>
                </div>
              </div>
            </div>

            {/* Smooth Infinite Marquee of Workspaces with Real Logos */}
            <div className="relative max-w-5xl mx-auto overflow-hidden py-2">
              <div className="pointer-events-none absolute inset-y-0 left-0 w-12 sm:w-20 bg-gradient-to-r from-white to-transparent z-10" />
              <div className="pointer-events-none absolute inset-y-0 right-0 w-12 sm:w-20 bg-gradient-to-l from-white to-transparent z-10" />

              <div className="flex w-max gap-3.5 animate-[kitaatur-marquee_28s_linear_infinite] hover:[animation-play-state:paused]">
                {[...SCHOOL_ECOSYSTEM_ORGS, ...SCHOOL_ECOSYSTEM_ORGS].map((org, idx) => (
                  <div
                    key={`${org.name}-${idx}`}
                    className="flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-blue-200 hover:bg-white transition-colors shrink-0 shadow-2xs"
                  >
                    <img
                      src={org.logo}
                      alt={org.name}
                      className="w-7 h-7 rounded-full object-cover border border-slate-200 bg-white shrink-0"
                    />
                    <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {org.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <style jsx>{`
          @keyframes kitaatur-marquee {
            0% {
              transform: translateX(0);
            }
            100% {
              transform: translateX(-50%);
            }
          }
          @media (prefers-reduced-motion: reduce) {
            .animate-\\[kitaatur-marquee_28s_linear_infinite\\] {
              animation: none;
              flex-wrap: wrap;
              justify-content: center;
              width: 100%;
            }
          }
        `}</style>
      </section>

      {/* Features Section - Bento Grid */}
      <section id="fitur" className="py-24 bg-white relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
            <h2 className="text-blue-600 font-bold tracking-wider uppercase text-xs sm:text-sm mb-2.5">Fitur Lengkap</h2>
            <h3 className="text-2xl sm:text-3xl md:text-5xl font-black text-slate-900 mb-3 sm:mb-6 tracking-tight">
              Satu Aplikasi, <br className="hidden sm:inline" />Urusan Organisasi Beres Semua
            </h3>
            <p className="text-slate-600 text-sm sm:text-base md:text-lg max-w-xl mx-auto">
              Tampilan simpel yang langsung nyambung di tangan siapa aja. Hemat waktu, hemat kertas.
            </p>
          </div>

          <div className="flex flex-col gap-24 md:gap-32 pb-12">
            
            {/* Feature 1: Presensi */}
            <div className="flex flex-col md:flex-row items-center gap-12 md:gap-16">
              <div className="w-full md:w-1/2 flex flex-col items-center md:items-start text-center md:text-left">
                <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-6 shadow-lg shadow-emerald-100/50">
                  <ClipboardCheck className="w-8 h-8" />
                </div>
                <h4 className="text-2xl sm:text-3xl font-black text-slate-900 mb-4">Presensi QR Tanpa Kertas</h4>
                <p className="text-slate-600 text-base sm:text-lg font-medium leading-relaxed">
                  Bikin sesi rapat atau kegiatan, scan QR, beres. Ada fitur Bantu Presensi juga biar panitia bisa gantian jaga absen tanpa ribet nyatet manual.
                </p>
              </div>
              <div className="w-full md:w-1/2 relative flex justify-center">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 md:w-80 md:h-80 bg-emerald-200/40 rounded-full blur-3xl -z-10" />
                <img 
                  src="/images/mockups/KitaAturMockNew (2).png" 
                  alt="Kelola dan Validasi Presensi" 
                  className="w-52 sm:w-64 md:w-72 h-auto drop-shadow-2xl transition-transform hover:-translate-y-2 duration-500" 
                />
              </div>
            </div>

            {/* Feature 2: Keuangan */}
            <div className="flex flex-col md:flex-row-reverse items-center gap-12 md:gap-16">
              <div className="w-full md:w-1/2 flex flex-col items-center md:items-start text-center md:text-left">
                <div className="w-16 h-16 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mb-6 shadow-lg shadow-blue-100/50">
                  <Wallet className="w-8 h-8" />
                </div>
                <h4 className="text-2xl sm:text-3xl font-black text-slate-900 mb-4">Kas Transparan & Bayar QRIS di Aplikasi</h4>
                <p className="text-slate-600 text-base sm:text-lg font-medium leading-relaxed">
                  Catat uang masuk-keluar tanpa bikin curiga. Anggota tinggal scan QRIS langsung di aplikasi buat bayar kas, otomatis kecatat di buku kas, dan Bendahara bisa cairin dana gratis biaya admin.
                </p>
              </div>
              <div className="w-full md:w-1/2 relative flex justify-center">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 md:w-80 md:h-80 bg-blue-200/40 rounded-full blur-3xl -z-10" />
                <img 
                  src="/images/mockups/KitaAturMockNew(8).png" 
                  alt="Manajemen Kas dan Keuangan Organisasi" 
                  className="w-52 sm:w-64 md:w-72 h-auto drop-shadow-2xl transition-transform hover:-translate-y-2 duration-500" 
                />
              </div>
            </div>

            {/* Feature 3: Analisis Kehadiran */}
            <div className="flex flex-col md:flex-row items-center gap-12 md:gap-16">
              <div className="w-full md:w-1/2 flex flex-col items-center md:items-start text-center md:text-left">
                <div className="w-16 h-16 rounded-2xl bg-sky-100 text-[#0087FF] flex items-center justify-center mb-6 shadow-lg shadow-sky-100/50">
                  <TrendingUp className="w-8 h-8" />
                </div>
                <h4 className="text-2xl sm:text-3xl font-black text-slate-900 mb-4">Pantau Keaktifan Pakai AI</h4>
                <p className="text-slate-600 text-base sm:text-lg font-medium leading-relaxed">
                  Gak perlu hitung manual siapa yang paling rajin. Ada Rapor Kedisiplinan berbasis AI, deteksi pola bolos lebih cepat, plus klasemen otomatis biar anggota makin semangat ikut kegiatan.
                </p>
              </div>
              <div className="w-full md:w-1/2 relative flex justify-center">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 md:w-80 md:h-80 bg-sky-200/40 rounded-full blur-3xl -z-10" />
                <img 
                  src="/images/mockups/KitaAturMockNew(7).png" 
                  alt="Analisis Kehadiran dan Rapor AI" 
                  className="w-52 sm:w-64 md:w-72 h-auto drop-shadow-2xl transition-transform hover:-translate-y-2 duration-500" 
                />
              </div>
            </div>

          </div>

          {/* Feature 4: Biar Kita Yang Atur Banner */}
          <div className="mt-6 sm:mt-8 bg-gradient-to-br from-sky-500 via-[#0087FF] to-blue-600 rounded-2xl sm:rounded-3xl p-6 sm:p-10 md:p-12 border-2 sm:border-4 border-white shadow-xl shadow-blue-500/15 relative overflow-hidden text-white flex flex-col justify-center items-center text-center group">
            <div className="absolute top-0 right-0 w-full h-full bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2MCIgaGVpZ2h0PSI2MCI+CjxwYXRoIGQ9Ik01NC42MjcgMTEuMzhBNDEuODYgNDEuODYgMCAwIDAgNDEuMzggMjguMjNhNDEuODYgNDEuODYgMCAwIDAgMTMuMjQ3IDE2Ljg1IDQxLjg2 NDEuODYgMCAwIDAgMTMuMjQ3LTE2Ljg1IDQxLjg2 NDEuODYgMCAwIDAtMTMuMjQ3LTE2Ljg1eiIgZmlsbD0iIzEwYjliMSIgZmlsbC1vcGFjaXR5PSIwLjA1Ii8+Cjwvc3ZnPg==')] opacity-20 mix-blend-overlay" />
            <div className="absolute -top-32 -left-32 w-80 h-80 bg-white/20 blur-3xl rounded-full pointer-events-none" />
            <div className="absolute -bottom-32 -right-32 w-80 h-80 bg-sky-400/30 blur-3xl rounded-full pointer-events-none" />
            
            <div className="relative z-10 max-w-xl px-2">
              <h4 className="text-xl sm:text-2xl md:text-3xl font-extrabold mb-2 sm:mb-3 leading-snug tracking-tight">
                Urusan Ribet? Biar Kita Yang Atur!
              </h4>
              <p className="text-blue-50 font-normal text-xs sm:text-sm md:text-base leading-relaxed mx-auto">
                Kamu fokus jalanin program kerja dan seru-seruan bareng tim. Urusan absen, kas, dan surat, biar sistem yang beresin.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Value Proposition / Details */}
      <section id="keunggulan" className="py-24 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div className="order-2 lg:order-1 relative">
              <div className="absolute inset-0 bg-blue-200/50 rounded-3xl transform rotate-3 scale-105 -z-10" />
              <img 
                src="/images/mockups/KitaAturMockNew (4).png" 
                alt="Akses Cepat dan Fleksibel" 
                className="w-56 sm:w-72 md:w-80 mx-auto h-auto drop-shadow-2xl"
              />
              
              {/* Floating Stat */}
              <div className="absolute -bottom-6 -left-6 bg-white p-5 rounded-2xl shadow-xl border border-slate-100 flex items-center gap-4 animate-bounce" style={{animationDuration: '3s'}}>
                <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center text-blue-600">
                  <TrendingUp className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-500">Efisiensi Waktu</p>
                  <p className="text-2xl font-black text-slate-900">+80%</p>
                </div>
              </div>
            </div>
            
            <div className="order-1 lg:order-2">
              <h2 className="text-2xl sm:text-3xl md:text-5xl font-black text-slate-900 mb-3 sm:mb-6 tracking-tight">
                Fokus Bikin Acara Jalan, <br className="hidden sm:inline" />Bukan Pusing Administrasi.
              </h2>
              <p className="text-sm sm:text-base md:text-lg text-slate-600 mb-6 sm:mb-8 font-medium leading-relaxed">
                KitaAtur beresin semua kerjaan rutin organisasi, jadi kamu dan pengurus bisa lebih banyak waktu buat ngembangin komunitas.
              </p>
              
              <ul className="space-y-6">
                {[
                  { title: "Langsung Paham Sekali Buka", desc: "Tampilan bersih dan gampang dipakai siapa aja, bahkan buat pengurus baru tanpa perlu baca buku panduan tebal.", icon: CheckCircle2 },
                  { title: "Bisa Dibuka dari Mana Aja", desc: "Berbasis cloud. Mau buka dari HP pas di lapangan atau laptop pas lagi rapat, semua data langsung sinkron.", icon: Globe2 },
                  { title: "Data Organisasi Tetap Aman", desc: "Pakai enkripsi standar industri dan isolasi data yang ketat biar catatan kas dan anggota gak bocor ke mana-mana.", icon: ShieldCheck }
                ].map((item, idx) => (
                  <li key={idx} className="flex gap-4">
                    <div className="mt-1">
                      <item.icon className="w-6 h-6 text-blue-600" />
                    </div>
                    <div>
                      <h4 className="text-xl font-bold text-slate-900 mb-1">{item.title}</h4>
                      <p className="text-slate-600">{item.desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Kas Digital QRIS & Penarikan Dana Section */}
      <section id="kas-digital" className="py-16 bg-slate-50 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-12 shadow-sm relative">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              
              {/* Left: Value Proposition */}
              <div className="lg:col-span-7 flex flex-col items-start text-left">
                <p className="text-[#0087FF] font-bold tracking-wider uppercase text-xs sm:text-sm mb-2">
                  Kas Digital Terintegrasi KitaPay
                </p>

                <h3 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight leading-tight mb-4">
                  Bayar Kas Tinggal Scan QRIS, Tarik Dana Rp 0 Biaya Admin
                </h3>

                <p className="text-slate-600 text-base sm:text-lg leading-relaxed mb-6 max-w-xl font-normal">
                  Gak ada lagi drama nagih kas atau cek mutasi satu-satu. Anggota tinggal scan QRIS langsung di aplikasi, kas langsung kecatat otomatis, dan Bendahara bisa cairin saldo tanpa potongan.
                </p>

                {/* Benefit highlights */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full mb-8 text-sm text-slate-700 font-medium">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-[#0087FF] shrink-0" />
                    <span>100% nominal kas masuk utuh ke organisasi</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-[#0087FF] shrink-0" />
                    <span>Begitu lunas, langsung kecatat di buku kas</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-[#0087FF] shrink-0" />
                    <span>Bendahara tarik dana Rp 0 (gratis biaya admin)</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-[#0087FF] shrink-0" />
                    <span>Settlement otomatis H+1 jam 12.00 WIB</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-3.5 w-full">
                  <Link
                    href="/register"
                    className="min-h-[44px] px-6 py-3 bg-[#0087FF] hover:bg-[#0077E6] text-white font-bold rounded-xl shadow-lg shadow-blue-600/20 text-sm sm:text-base flex items-center gap-2 transition-all"
                  >
                    <span>Cobain Kas Digital Gratis</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    href="#harga"
                    className="min-h-[44px] px-5 py-3 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold rounded-xl border border-slate-200 text-sm flex items-center gap-2 transition-colors"
                  >
                    <span>Cek Kuota & Add-on</span>
                  </Link>
                </div>
              </div>

              {/* Right: Official KitaPay Rules Card */}
              <div className="lg:col-span-5">
                <div className="rounded-2xl bg-slate-50 p-6 border border-slate-200 space-y-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0087FF] shrink-0">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">Skema Transparan KitaPay</p>
                      <p className="text-xs text-slate-500">Biaya layanan QRIS ditanggung pembayar</p>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                      <span className="text-slate-600 font-medium">QRIS Rp 1 - Rp 100.000</span>
                      <span className="font-bold text-slate-900">Rp 1.500 flat</span>
                    </div>
                    <div className="flex items-center justify-between bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                      <span className="text-slate-600 font-medium">QRIS di atas Rp 100.000</span>
                      <span className="font-bold text-slate-900">1,5%</span>
                    </div>
                    <div className="flex items-center justify-between bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                      <span className="text-slate-600 font-medium">Biaya Penarikan Bendahara</span>
                      <span className="font-bold text-emerald-600">Gratis (Rp 0)</span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200/80 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5" />
                      Channel Penarikan Resmi
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { name: 'Bank Jago', src: '/logos/jago-logo.svg' },
                        { name: 'SeaBank', src: '/logos/seabank-logo.svg' },
                        { name: 'DANA', src: '/logos/dana-logo.svg' },
                        { name: 'GoPay', src: '/logos/gopay-logo.svg' }
                      ].map((ch) => (
                        <span
                          key={ch.name}
                          className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 inline-flex items-center gap-2 text-xs font-semibold text-slate-700"
                        >
                          <img src={ch.src} alt={ch.name} className="h-3.5 max-w-[44px] w-auto object-contain" />
                          <span>{ch.name}</span>
                        </span>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Minimal penarikan Rp 10.000 • Operasional Senin-Jumat, 09.00-20.00 WIB
                    </p>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section: Freemium + Pay-As-You-Go Add-ons */}
      <section id="harga" className="py-24 bg-white relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <h2 className="text-[#0087FF] font-bold tracking-wider uppercase text-sm mb-3">Harga & Add-on</h2>
            <h3 className="text-3xl md:text-5xl font-black text-slate-900 mb-5 tracking-tight">
              Fitur Inti Gratis Rp 0. Bayar Cuma Pas Butuh Ekstra.
            </h3>
            <p className="text-slate-600 text-base sm:text-lg">
              Gak ada lagi langganan wajib tiap bulan. Langsung mulai gratis pakai kuota dasar, lalu tambah kapasitas kapan aja organisasimu makin gede.
            </p>
          </div>

          {/* Freemium Core Panel */}
          <div className="bg-slate-50 border border-slate-200 rounded-3xl p-6 sm:p-8 md:p-10 mb-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0087FF]">Paket Dasar Freemium</p>
              <h4 className="text-2xl sm:text-3xl font-black text-slate-900">KitaAtur Gratis Selamanya</h4>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold text-[#0087FF]">Rp 0</span>
                <span className="text-slate-500 font-semibold text-sm">/ selamanya</span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Kamu bisa bikin sampai 2 workspace organisasi gratis sebagai Ketua/Pembuat, dan bebas gabung ke workspace lain tanpa batas.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  href="/register"
                  className="min-h-[44px] inline-flex items-center justify-center px-6 py-2.5 bg-[#0087FF] hover:bg-[#006BD1] text-white font-bold text-sm rounded-xl transition-colors"
                >
                  Yuk, Daftar Gratis
                </Link>
                <Link
                  href="/pricing"
                  className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-sm rounded-xl transition-colors"
                >
                  Lihat Rincian Harga
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                'Manajemen Presensi (QR, GPS, NFC, Jadwal)',
                'Pencatatan Kas & Bayar Iuran via QRIS In-App',
                'Inventaris Barang & Peminjaman',
                'Laporan Kegiatan & Notulen Rapat',
                'Pengelolaan Arsip Surat Masuk & Keluar',
                'Kuota Dasar: Maks. 30 Member (tamu QR tidak dihitung)',
                'Kuota Dasar: Maks. 50 MB Penyimpanan (CDN + data)',
                'Kuota Dasar: Maks. 3 Fam Link (Cabang)'
              ].map((feature, idx) => (
                <div key={idx} className="flex items-start gap-2.5 bg-white border border-slate-200/80 rounded-xl p-3.5">
                  <Check className="w-4 h-4 text-[#0087FF] shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="text-xs font-semibold text-slate-700 leading-relaxed">{feature}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Pay-As-You-Go Add-ons Grid */}
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h4 className="text-xl sm:text-2xl font-black text-slate-900">Add-on Ekspansi Kapasitas (Pay-As-You-Go)</h4>
                <p className="text-sm text-slate-600 mt-1">
                  Pembayaran QRIS instan via KitaPay. Tiga add-on kapasitas bersifat sekali beli permanen untuk workspace tujuan.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {LANDING_ADDONS.map((addon) => {
                const Icon = addon.icon;
                return (
                  <div
                    key={addon.name}
                    className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-start gap-4">
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${addon.accent}`}>
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h5 className="font-bold text-slate-900 text-base">{addon.name}</h5>
                          <span className="text-lg font-extrabold text-slate-900">{addon.price}</span>
                        </div>
                        <p className="text-xs font-semibold text-[#0087FF]">
                          {addon.unit} ({addon.cycle})
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">{addon.desc}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-xs text-slate-500 text-center pt-2">
              Harga add-on dasar belum termasuk PPN 11% dan biaya layanan KitaPay sesuai ketentuan. Untuk kebutuhan skala besar/kustom sekolah,{' '}
              <a
                href="https://wa.me/6281219363321?text=Halo%20Tim%20KitaAtur,%20saya%20ingin%20konsultasi%20kebutuhan%20organisasi%20atau%20sekolah"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0087FF] font-semibold hover:underline"
              >
                hubungi tim kami via WhatsApp
              </a>.
            </p>
          </div>
        </div>
      </section>

      {/* FAQ Section - Interactive Modern Accordion (Option 1) */}
      <section id="faq" className="py-16 sm:py-24 bg-slate-50 relative">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10 sm:mb-14">
            <h2 className="text-blue-600 font-bold tracking-wider uppercase text-xs sm:text-sm mb-2.5">FAQ</h2>
            <h3 className="text-2xl sm:text-3xl md:text-5xl font-black text-slate-900 tracking-tight mb-3">
              Sering Ditanyain Nih
            </h3>
            <p className="text-slate-600 text-sm sm:text-base max-w-xl mx-auto">
              Jawaban cepat soal kuota gratis, add-on kapasitas, kas QRIS, keamanan data, sampai cara pakai KitaAtur.
            </p>
          </div>
          
          <div className="space-y-3.5">
            {faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={idx}
                  className={`rounded-2xl border transition-all duration-300 overflow-hidden ${
                    isOpen 
                      ? 'bg-white border-blue-500/40 shadow-sm shadow-blue-500/5 ring-1 ring-blue-500/10' 
                      : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-2xs'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between text-left p-5 sm:p-6 gap-4 group"
                    aria-expanded={isOpen}
                  >
                    <span className={`text-base sm:text-lg font-bold transition-colors ${
                      isOpen ? 'text-blue-600' : 'text-slate-900 group-hover:text-blue-600'
                    }`}>
                      {faq.q}
                    </span>
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform duration-300 ${
                        isOpen 
                          ? 'bg-blue-50 text-blue-600 rotate-180' 
                          : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-700'
                      }`}
                    >
                      <ChevronDown className="w-4 h-4 transition-transform duration-300" />
                    </div>
                  </button>

                  <div
                    className={`grid transition-all duration-300 ease-in-out ${
                      isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-1 text-slate-600 text-sm sm:text-base leading-relaxed border-t border-slate-100/80">
                        {faq.a}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Help CTA Card */}
          <div className="mt-10 sm:mt-12 bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 text-center flex flex-col sm:flex-row items-center justify-between gap-6 shadow-2xs">
            <div className="text-center sm:text-left">
              <h4 className="text-base sm:text-lg font-bold text-slate-900 mb-1">
                Masih bingung atau ada pertanyaan lain?
              </h4>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md">
                Ngobrol aja langsung sama tim kami soal kuota workspace, add-on, kas QRIS, atau setup presensi organisasimu.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0 w-full sm:w-auto">
              <a
                href="https://wa.me/6281219363321?text=Halo%20Tim%20KitaAtur,%20saya%20ingin%20bertanya%20seputar%20aplikasi"
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-xs transition-all active:scale-95"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Chat WhatsApp</span>
              </a>
              <a
                href="mailto:support.kitaatur@gmail.com"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition-all active:scale-95"
              >
                <span>Email Kami</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Download Section (Mobile & Windows Desktop) */}
      <section id="unduh" className="py-24 bg-white relative border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-blue-600 font-bold tracking-wider uppercase text-sm mb-3">Aplikasi</h2>
            <h3 className="text-3xl sm:text-4xl md:text-5xl font-black text-slate-900 tracking-tight mb-4">
              Download KitaAtur di HP & Laptopmu
            </h3>
            <p className="text-slate-600 text-base sm:text-lg font-medium">
              Biar scan presensi di lapangan makin ngebut dan ngurus buku kas di laptop makin lega.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto items-stretch">
            {/* Card 1: Android */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-8 flex flex-col justify-between hover:border-slate-300 transition-colors">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-11 h-11 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center text-slate-700 shadow-2xs">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-500 bg-white border border-slate-200/80 px-2.5 py-1 rounded-full">
                    v1.0.0 • 3.8 MB
                  </span>
                </div>

                <h4 className="text-xl font-bold text-slate-900 mb-2">Android (.apk)</h4>
                <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                  Untuk panitia dan seluruh anggota. Presensi langsung lewat pemindai kamera tanpa perlu membuka browser.
                </p>

                <ul className="space-y-3 mb-8 text-sm text-slate-600">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>Pemindai kamera QR presensi langsung aktif</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>Dukungan masuk dengan Google dan akun email</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>Kompatibel dengan Android 7.0 hingga versi terbaru</span>
                  </li>
                </ul>
              </div>

              <div>
                <a
                  href="/downloads/KitaAtur.apk"
                  download="KitaAtur.apk"
                  className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl text-center transition flex items-center justify-center gap-2 shadow-xs active:scale-[0.99]"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh untuk Android (.apk)</span>
                </a>
                <p className="text-center text-xs text-slate-400 mt-3">
                  Instal langsung di perangkat Android • Bebas iklan
                </p>
              </div>
            </div>

            {/* Card 2: Windows */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-8 flex flex-col justify-between hover:border-slate-300 transition-colors">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-11 h-11 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center text-slate-700 shadow-2xs">
                    <Monitor className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-500 bg-white border border-slate-200/80 px-2.5 py-1 rounded-full">
                    v1.0.0 • 81 MB
                  </span>
                </div>

                <h4 className="text-xl font-bold text-slate-900 mb-2">Windows (.exe)</h4>
                <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                  Untuk ketua dan bendahara. Kelola pembukuan, transaksi kas, dan ekspor laporan di layar penuh.
                </p>

                <ul className="space-y-3 mb-8 text-sm text-slate-600">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>Shortcut otomatis di Desktop dan Windows Start Menu</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>Pengelolaan tabel kas luas dan ekspor laporan</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>Kompatibel dengan Windows 10 & 11 (64-bit)</span>
                  </li>
                </ul>
              </div>

              <div>
                <a
                  href="/downloads/KitaAtur-Setup.exe"
                  download="KitaAtur-Setup.exe"
                  className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl text-center transition flex items-center justify-center gap-2 shadow-xs active:scale-[0.99]"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh untuk Windows (.exe)</span>
                </a>
                <p className="text-center text-xs text-slate-400 mt-3">
                  Installer mandiri untuk PC dan laptop
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-14 sm:py-20 md:py-24 relative overflow-hidden bg-[#0087FF]">
        <div className="absolute inset-0 bg-gradient-to-tr from-blue-700 via-[#0087FF] to-sky-500 pointer-events-none opacity-90" />
        <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-white/10 rounded-full blur-3xl pointer-events-none translate-x-1/3 -translate-y-1/3" />
        
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center relative z-10 text-white">
          <h2 className="text-2xl sm:text-3xl md:text-5xl font-black mb-3 sm:mb-4 leading-tight tracking-tight">
            Siap Bikin Organisasimu <br className="hidden sm:inline" />Makin Rapi & Sat-Set?
          </h2>
          <p className="text-sm sm:text-base md:text-lg text-blue-100 mb-6 sm:mb-8 font-normal max-w-xl mx-auto leading-relaxed">
            Tinggalin cara ribet dan kertas tercecer. Mulai pakai KitaAtur sekarang, 100% gratis Rp 0.
          </p>
          <Link href="/register" className="inline-block bg-white text-blue-600 hover:bg-slate-50 text-sm sm:text-base font-bold px-7 py-3 sm:px-9 sm:py-3.5 rounded-full shadow-lg transition-all hover:scale-105 active:scale-95">
            Yuk, Daftar Gratis
          </Link>
          <p className="mt-4 text-xs sm:text-sm text-blue-200 font-normal">Tanpa kartu kredit • Setup gak sampai 2 menit</p>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-slate-50 text-slate-600 py-16 border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-12 md:gap-8">
          
          {/* Kolom 1: Brand & Kontak */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center p-1.5 shadow-sm border border-slate-200">
                <img src="/logo.png" alt="KitaAtur" className="w-full h-full object-contain" />
              </div>
              <span className="text-2xl font-extrabold tracking-tight text-slate-900">KitaAtur</span>
            </div>
            <p className="text-sm mt-2 max-w-xs leading-relaxed text-slate-500">
              Aplikasi manajemen organisasi yang modern, transparan, dan bebas kertas. Fokus pada tujuan, bukan administrasi.
            </p>
            <div className="flex flex-col gap-1 mt-4 text-sm">
              <p className="font-semibold text-slate-400 uppercase tracking-wider text-xs mb-1">Email Bantuan:</p>
              <a href="mailto:support.kitaatur@gmail.com" className="text-blue-600 hover:text-blue-700 font-bold inline-flex items-center transition-colors">
                support.kitaatur@gmail.com
              </a>
            </div>
            <div className="flex flex-col gap-1 mt-2 text-sm">
              <p className="font-semibold text-slate-400 uppercase tracking-wider text-xs mb-1">Instagram Resmi:</p>
              <a 
                href="https://www.instagram.com/kitaekosistem.id" 
                target="_blank" 
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 text-slate-700 hover:text-blue-600 font-semibold transition-colors group w-fit"
              >
                <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center text-white shadow-2xs group-hover:scale-105 transition-transform">
                  <Instagram className="w-3.5 h-3.5" />
                </div>
                <span className="group-hover:underline">@kitaekosistem.id</span>
              </a>
            </div>
            <div className="flex flex-col gap-1 mt-2 text-sm">
              <p className="font-semibold text-slate-400 uppercase tracking-wider text-xs mb-1">Alamat:</p>
              <p className="text-slate-500 font-medium leading-relaxed max-w-xs">
                Jl. Baru Perjuangan No.70 RT01/07, MargaMulya, Bekasi Utara, Kota Bks 17121
              </p>
            </div>
          </div>

          {/* Kolom 2: Link Penting */}
          <div className="flex flex-col gap-4 md:pl-10">
            <h4 className="text-slate-900 font-bold mb-2">Tautan Penting</h4>
            <div className="flex flex-col gap-3 text-sm font-medium">
              <Link href="/pricing" className="hover:text-blue-600 transition-colors">
                Harga & Add-on
              </Link>
              <Link href="/changelog" className="hover:text-blue-600 transition-colors">
                Changelog
              </Link>
              <Link href="/privacy" className="hover:text-blue-600 transition-colors">Kebijakan Privasi</Link>
              <Link href="/terms" className="hover:text-blue-600 transition-colors">Syarat & Ketentuan</Link>
              <Link href="#unduh" className="hover:text-blue-600 transition-colors">Unduh Aplikasi (.apk & .exe)</Link>
              <Link href="#faq" className="hover:text-blue-600 transition-colors">FAQ</Link>
            </div>
          </div>

          {/* Kolom 3: Powered by Rinz Group & Keamanan */}
          <div className="flex flex-col gap-6 justify-between h-full">
            <div className="flex flex-col gap-5">
              <div>
                <h4 className="text-slate-900 font-bold mb-2">Dipersembahkan oleh</h4>
                <div className="flex items-center gap-3 mt-1">
                  <img src="/icons/RINZ%20GROUP.png" alt="Rinz Group" className="h-7 object-contain opacity-80 hover:opacity-100 transition-opacity" />
                </div>
              </div>

              <div>
                <h4 className="text-slate-900 font-bold mb-2.5">Keamanan Data</h4>
                <div className="flex items-center gap-2.5 pt-0.5">
                  <img 
                    src="/licenses-AES-256.webp" 
                    alt="AES 256" 
                    className="w-9 h-9 object-contain select-none shrink-0" 
                  />
                  <div className="text-left">
                    <span className="text-xs font-bold text-slate-800 block leading-tight">AES 256</span>
                    <span className="text-[11px] text-slate-400">Standar Enkripsi Keamanan</span>
                  </div>
                </div>
              </div>
            </div>

            <p className="text-xs mt-auto pt-4 text-slate-500 border-t border-slate-200/80 md:border-t-0">
              &copy; {new Date().getFullYear()} RinzGroup.<br className="hidden sm:inline" /> All rights reserved.
            </p>
          </div>

        </div>
      </footer>
    </div>
  );
}
