import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from 'react-hot-toast';
import { ConfirmProvider } from '@/components/ui/ConfirmDialog';
import { ServiceWorkerRegistration } from '@/components/ServiceWorkerRegistration';
import { NativeNotificationBanner } from '@/components/ui/NativeNotificationBanner';
import { SplashScreen } from '@/components/ui/SplashScreen';
import { cookies } from 'next/headers';


const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://kitatur.rinzgroup.web.id';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "KitaAtur - Urus Organisasi Jadi Lebih Sat-Set & Beres",
    template: "%s | KitaAtur",
  },
  description: "KitaAtur adalah aplikasi manajemen organisasi gratis Rp 0 untuk presensi QR, bayar kas via QRIS, inventaris barang, laporan kegiatan, dan arsip surat.",
  keywords: ["kitaatur", "presensi qr", "uang kas organisasi", "bayar kas qris", "manajemen organisasi", "aplikasi ekskul", "inventaris organisasi"],
  authors: [{ name: "RinzGroup" }],
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1,
    },
  },
  openGraph: {
    title: "KitaAtur - Urus Organisasi Jadi Lebih Sat-Set & Beres",
    description: "Semua fitur inti gratis Rp 0. Presensi QR, bayar kas via QRIS di aplikasi, inventaris barang, laporan kegiatan, hingga arsip surat dalam satu aplikasi.",
    url: SITE_URL,
    siteName: "KitaAtur",
    locale: "id_ID",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "KitaAtur - Urus Organisasi Jadi Lebih Sat-Set & Beres",
    description: "Semua fitur inti gratis Rp 0. Presensi QR, bayar kas via QRIS di aplikasi, inventaris barang, laporan kegiatan, hingga arsip surat.",
  },
  manifest: '/manifest.json',
  icons: {
    icon: '/logo.png',
    apple: '/icons/icon-192x192.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'KitaAtur',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: '#0087FF',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = cookies();
  const splashShown = cookieStore.get('kitaatur_splash_shown');

  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="KitaAtur" />
        <link rel="apple-touch-icon" href="/icons/icon-192x192.png" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify([
              {
                '@context': 'https://schema.org',
                '@type': 'WebSite',
                name: 'KitaAtur',
                alternateName: 'KitaAtur App',
                url: SITE_URL,
              },
              {
                '@context': 'https://schema.org',
                '@type': 'SoftwareApplication',
                name: 'KitaAtur',
                applicationCategory: 'BusinessApplication',
                operatingSystem: 'Web, Android, Windows',
                description:
                  'Aplikasi manajemen organisasi gratis Rp 0 untuk presensi QR, bayar kas via QRIS, inventaris barang, laporan kegiatan, dan arsip surat.',
                url: SITE_URL,
                offers: {
                  '@type': 'Offer',
                  price: '0',
                  priceCurrency: 'IDR',
                },
              },
            ]),
          }}
        />
      </head>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <SplashScreen hasSeenSplash={!!splashShown}>
          <ConfirmProvider>
            {children}
            <Toaster
              position="top-center"
              toastOptions={{
                className: '!rounded-2xl !bg-white !text-slate-900 !border !border-slate-200/90 !shadow-xl !px-4 !py-3 !text-xs sm:!text-sm !font-semibold !max-w-md',
                duration: 3500,
                success: {
                  iconTheme: {
                    primary: '#0087FF',
                    secondary: '#ffffff',
                  },
                },
                error: {
                  iconTheme: {
                    primary: '#ef4444',
                    secondary: '#ffffff',
                  },
                },
              }}
            />
            <NativeNotificationBanner />
          </ConfirmProvider>
        </SplashScreen>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}

