import cron from 'node-cron'
import { prisma } from '../config/db'
import { reconcileAllWorkspacesStorage } from '../services/quota.service'
import { sendPushNotification } from '../controllers/notification.controller'

/**
 * Auto-Retention, Storage Reconciliation & In-Bio Expiry Jobs
 */
export function initCleanupJob() {
  // 1. Setiap jam: auto-expire transaksi add-on yang melewati batas bayar QRIS (1 jam)
  cron.schedule('0 * * * *', async () => {
    try {
      const now = new Date()
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000)
      const expired = await prisma.addon_transactions.updateMany({
        where: {
          status: 'unpaid',
          OR: [
            { payment_expires_at: { lt: now } },
            { created_at: { lt: oneHourAgo } }
          ]
        },
        data: { status: 'expired', updated_at: now }
      })
      if (expired.count > 0) {
        console.log(`[BILLING CRON] ${expired.count} transaksi add-on unpaid ditandai expired.`)
      }
    } catch (err) {
      console.error('[BILLING CRON] Gagal auto-expire transaksi add-on:', err)
    }
  })

  // 2. Setiap hari pukul 02:00 WIB: retensi notifikasi + rekonsiliasi exact storage (pg_column_size + workspace_files)
  cron.schedule('0 2 * * *', async () => {
    try {
      console.log('[CLEANUP] Menjalankan pembersihan retensi data & rekonsiliasi storage...')

      const deletedRead = await prisma.notifications.deleteMany({
        where: {
          is_read: true,
          created_at: {
            lt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
          }
        }
      })

      const deletedOld = await prisma.notifications.deleteMany({
        where: {
          created_at: {
            lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
          }
        }
      })

      const reconciled = await reconcileAllWorkspacesStorage()
      console.log(
        `[CLEANUP] Selesai: Dihapus ${deletedRead.count} notif terbaca, ${deletedOld.count} notif >30 hari, rekonsiliasi storage ${reconciled} workspace.`
      )
    } catch (err) {
      console.error('[CLEANUP] Gagal menjalankan pembersihan & rekonsiliasi:', err)
    }
  })

  // 3. Setiap hari pukul 08:00 WIB: pengingat perpanjangan In-Bio Link (H-3, H-1, dan saat Grace Period)
  cron.schedule('0 8 * * *', async () => {
    try {
      const now = new Date()
      const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000)

      const expiringQuotas = await prisma.workspace_quotas.findMany({
        where: {
          is_unlimited_override: false,
          in_bio_expires_at: { not: null, lte: threeDaysFromNow },
          in_bio_grace_until: { gte: now }
        },
        include: {
          organization: {
            select: {
              id: true,
              name: true,
              slug: true,
              organization_members: {
                where: { role: { in: ['head', 'bendahara'] } },
                select: { profile_id: true }
              }
            }
          }
        }
      })

      for (const q of expiringQuotas) {
        if (!q.in_bio_expires_at || !q.organization) continue
        const expMs = new Date(q.in_bio_expires_at).getTime()
        const daysLeft = Math.ceil((expMs - now.getTime()) / (1000 * 60 * 60 * 24))

        let title = ''
        let body = ''
        if (daysLeft <= 0 && q.in_bio_grace_until) {
          const graceLeft = Math.max(
            0,
            Math.ceil((new Date(q.in_bio_grace_until).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
          )
          title = 'In-Bio Link dalam Masa Tenggang'
          body = `Langganan In-Bio Link ${q.organization.name} telah berakhir. Tersisa ${graceLeft} hari masa tenggang sebelum halaman dinonaktifkan.`
        } else if (daysLeft === 3 || daysLeft === 1) {
          title = `In-Bio Link Berakhir ${daysLeft} Hari Lagi`
          body = `Perpanjang In-Bio Link ${q.organization.name} (Rp10.000/bulan) agar tautan publik organisasi tetap aktif.`
        } else {
          continue
        }

        for (const m of q.organization.organization_members) {
          sendPushNotification(m.profile_id, title, body, `/org/${q.organization.slug}/settings`).catch(() => {})
        }
      }
    } catch (err) {
      console.error('[IN-BIO CRON] Gagal mengirim pengingat In-Bio Link:', err)
    }
  })

  console.log('✅ Cron Jobs Auto-Retention, Storage Reconciliation & In-Bio Reminder diinisialisasi.')
}
