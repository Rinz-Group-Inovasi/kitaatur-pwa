import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const runtime = 'nodejs'
export const alt = 'KitaAtur - Urus Organisasi Jadi Lebih Sat-Set & Beres'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function OpenGraphImage() {
  let logoDataUrl = ''
  try {
    const logoBuffer = await readFile(join(process.cwd(), 'public', 'logo.png'))
    logoDataUrl = `data:image/png;base64,${logoBuffer.toString('base64')}`
  } catch {
    logoDataUrl = ''
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #0087FF 0%, #006BD1 60%, #0052A3 100%)',
          padding: '64px 72px',
          color: '#FFFFFF',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Top brand bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div
            style={{
              width: '72px',
              height: '72px',
              borderRadius: '20px',
              background: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '10px',
            }}
          >
            {logoDataUrl ? (
              <img src={logoDataUrl} width={52} height={52} alt="KitaAtur" />
            ) : (
              <div style={{ fontSize: 34, fontWeight: 900, color: '#0087FF' }}>K</div>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '36px', fontWeight: 900, letterSpacing: '-0.02em' }}>
              KitaAtur
            </span>
            <span style={{ fontSize: '18px', color: '#DBEAFE', fontWeight: 600 }}>
              kitatur.rinzgroup.web.id
            </span>
          </div>
        </div>

        {/* Main headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '960px' }}>
          <div
            style={{
              fontSize: '58px',
              fontWeight: 900,
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
            }}
          >
            Urus Organisasi Jadi Lebih Sat-Set & Beres
          </div>
          <div style={{ fontSize: '26px', color: '#E0F2FE', lineHeight: 1.4, fontWeight: 500 }}>
            Semua fitur inti gratis Rp 0. Presensi QR, bayar kas via QRIS, inventaris barang, laporan kegiatan, sampai arsip surat.
          </div>
        </div>

        {/* Feature pills */}
        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
          {['Gratis Rp 0', 'Presensi QR', 'Bayar Kas QRIS', 'Tarik Dana Rp 0'].map((pill) => (
            <div
              key={pill}
              style={{
                background: 'rgba(255, 255, 255, 0.16)',
                border: '1px solid rgba(255, 255, 255, 0.3)',
                borderRadius: '999px',
                padding: '10px 22px',
                fontSize: '20px',
                fontWeight: 700,
                color: '#FFFFFF',
              }}
            >
              {pill}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  )
}

