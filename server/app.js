import './env.js'
import express from 'express'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { getConfig, logIncompleteConfigOnce } from './config.js'
import { pingDatabaseWithTimeout } from './db.js'
import { requireAuth } from './middleware/auth.js'
import {
  corsMiddleware,
  csrfProtectionMiddleware,
  noStorePrivateMiddleware,
} from './middleware/security.js'
import {
  errorHandler,
  notFoundHandler,
  requestContextMiddleware,
  requireConfiguredServer,
} from './middleware/errorHandler.js'
import authRoutes from './routes/auth.js'
import piecesRoutes from './routes/pieces.js'
import bookingsRoutes from './routes/bookings.js'
import customersRoutes from './routes/customers.js'
import categoriesRoutes from './routes/categories.js'
import settingsRoutes from './routes/settings.js'
import dashboardRoutes from './routes/dashboard.js'
import invoicesRoutes from './routes/invoices.js'
import uploadsRoutes from './routes/uploads.js'
import publicRoutes from './routes/public.js'
import heroSlidesRoutes from './routes/heroSlides.js'
import siteSettingsRoutes from './routes/siteSettings.js'
import enquiriesRoutes from './routes/enquiries.js'
import reviewsRoutes from './routes/reviews.js'
import ordersRoutes from './routes/orders.js'
import sitemapHandler from '../api/sitemap.js'

export function createApp() {
  logIncompleteConfigOnce(getConfig())
  const app = express()
  app.set('trust proxy', 1)

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://ik.imagekit.io'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          connectSrc: [
            "'self'",
            'https://upload.imagekit.io',
            'https://ik.imagekit.io',
            'https://www.google-analytics.com',
            'https://region1.google-analytics.com',
          ],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://www.googletagmanager.com'],
        },
      },
      crossOriginEmbedderPolicy: false,
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: { maxAge: 31536000, includeSubDomains: true },
    })
  )
  app.use(requestContextMiddleware)

  // DB-free lightweight liveness endpoint (safe when DB or env config is down)
  app.get('/api/ping', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({
      ok: true,
      time: new Date().toISOString(),
    })
  })

  // Public liveness + DB readiness probe (never blocked by incomplete non-DB config)
  app.get('/api/health', async (_req, res) => {
    const cfg = getConfig()
    if (!cfg.ok) {
      logIncompleteConfigOnce(cfg)
    }
    let db = 'down'
    let latestMigration = null

    if (cfg.databaseUrl) {
      try {
        const ping = await pingDatabaseWithTimeout(8000)
        db = ping.db
        latestMigration = ping.latestMigration
      } catch {
        db = 'down'
      }
    }

    const ok = cfg.ok && db === 'up'
    res.setHeader('Cache-Control', 'no-store')
    return res.status(ok ? 200 : 503).json({
      ok,
      config: cfg.configStatus,
      db,
      latestMigration,
      time: new Date().toISOString(),
    })
  })

  // Fail closed on every other route when core env configuration is missing or malformed
  app.use(requireConfiguredServer)

  app.use(corsMiddleware)
  app.use(cookieParser())
  app.use('/api/public/enquiries', express.json({ limit: '10kb' }))
  app.use('/api/public/reviews', express.json({ limit: '10kb' }))
  app.use(express.json({ limit: '200kb' }))
  app.use(csrfProtectionMiddleware)

  app.get('/sitemap.xml', sitemapHandler)
  app.use('/api/public', publicRoutes)
  app.use('/api/auth', noStorePrivateMiddleware, authRoutes)

  // Every other route requires a valid owner JWT cookie and never allows caching
  app.use('/api/pieces', noStorePrivateMiddleware, requireAuth, piecesRoutes)
  app.use('/api/bookings', noStorePrivateMiddleware, requireAuth, bookingsRoutes)
  app.use('/api/customers', noStorePrivateMiddleware, requireAuth, customersRoutes)
  app.use('/api/categories', noStorePrivateMiddleware, requireAuth, categoriesRoutes)
  app.use('/api/settings', noStorePrivateMiddleware, requireAuth, settingsRoutes)
  app.use('/api/dashboard', noStorePrivateMiddleware, requireAuth, dashboardRoutes)
  app.use('/api/invoices', noStorePrivateMiddleware, requireAuth, invoicesRoutes)
  app.use('/api/uploads', noStorePrivateMiddleware, requireAuth, uploadsRoutes)
  app.use('/api/hero-slides', noStorePrivateMiddleware, requireAuth, heroSlidesRoutes)
  app.use('/api/site-settings', noStorePrivateMiddleware, requireAuth, siteSettingsRoutes)
  app.use('/api/enquiries', noStorePrivateMiddleware, requireAuth, enquiriesRoutes)
  app.use('/api/reviews', noStorePrivateMiddleware, requireAuth, reviewsRoutes)
  app.use('/api/orders', noStorePrivateMiddleware, requireAuth, ordersRoutes)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

const app = createApp()
export default app
