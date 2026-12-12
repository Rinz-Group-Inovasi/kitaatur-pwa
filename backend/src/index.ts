import express from 'express'
import compression from 'compression'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import hpp from 'hpp'
import dotenv from 'dotenv'

dotenv.config()
process.env.TZ = process.env.TZ || 'Asia/Jakarta'

import personalRoutes from './routes/personal.routes'
import webhookRoutes from './routes/webhook.routes'
import subscriptionRoutes from './routes/subscription.routes'
import orgRoutes from './routes/org.routes'
import financialRoutes from './routes/financial.routes'
import attendanceRoutes from './routes/attendance.routes'
import paymentRoutes from './routes/payment.routes'
import meetingRoutes from './routes/meeting.routes'
import notificationRoutes from './routes/notification.routes'
import scheduleRoutes from './routes/schedule.routes'
import schoolRoutes from './routes/school.routes'
import adminRoutes from './routes/admin.routes'
import trialRoutes from './routes/trial.routes'
import aiAgentRoutes from './routes/ai-agent.routes'
import letterRoutes from './routes/letter.routes'
import inventoryRoutes from './routes/inventory.routes'
import whatsappRoutes from './routes/whatsapp.routes'
import violationRoutes from './routes/violation.routes'
import storageRoutes from './routes/storage.routes'
import inBioRoutes from './routes/inbio.routes'
import { initActiveWhatsAppSessions } from './services/whatsapp.service'

import { maintenanceCheck } from './middleware/maintenance.middleware'
import { antiScriptBotGuard } from './middleware/antiScript.middleware'

import { initJobs } from './jobs/reminder.job'
import { initSessionJobs } from './jobs/session.job'
import { initCleanupJob } from './jobs/cleanup.job'
import { initAiDigestJob } from './jobs/ai-digest.job'

const app = express()
const port = process.env.PORT || 5000

// Trust proxy if we are behind a reverse proxy (e.g. Railway, Vercel)
app.set('trust proxy', 1)

// Cybersecurity Middlewares
app.use(helmet())

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  max: 600, // batasi tiap IP maksimal 600 request per 15 menit
  message: {
    error: 'Terlalu banyak permintaan dari IP ini, silakan coba lagi setelah 15 menit'
  },
  standardHeaders: true, 
  legacyHeaders: false,
})
app.use(limiter)

// Initialize background jobs
initJobs()
initSessionJobs()
initCleanupJob()
initAiDigestJob()
initActiveWhatsAppSessions()

// Handle Chrome Private Network Access (PNA) block for Railway IPv6 addresses
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Private-Network', 'true')
  next()
})

app.use(cors({
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true
}))
app.use(compression())
app.use(express.json({ limit: '1mb' }))

// HTTP Parameter Pollution prevention
app.use(hpp())

// Anti-Script & Bot Shield (memblokir tools automasi seperti python, curl, scraper, dan prototype pollution)
app.use(antiScriptBotGuard)

// Maintenance Check Middleware (runs before all routes)
app.use(maintenanceCheck)

// Register Routes
app.use('/api/personal', personalRoutes)
app.use('/api/webhooks', webhookRoutes)
app.use('/api/payment', paymentRoutes)
app.use('/api/subscription', subscriptionRoutes)
app.use('/api/subscriptions', subscriptionRoutes)
app.use('/api/org', storageRoutes)
app.use('/api/org', orgRoutes)
app.use('/api/org-financial', financialRoutes)
app.use('/api/org-attendance', attendanceRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/org-meeting', meetingRoutes)
app.use('/api/org-schedule', scheduleRoutes)
app.use('/api/school', schoolRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/trial', trialRoutes)
app.use('/api/ai', aiAgentRoutes)
app.use('/api/org-letter', letterRoutes)
app.use('/api/org-inventory', inventoryRoutes)
app.use('/api/whatsapp', whatsappRoutes)
app.use('/api/org-violation', violationRoutes)
app.use('/api/in-bio', inBioRoutes)

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() })
})

// Global Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err.stack)
  res.status(500).json({ error: 'Internal Server Error' })
})

app.listen(port, () => {
  console.log(`[KitaAtur Server] Running on http://localhost:${port}`)
})
export default app
