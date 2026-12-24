import { getConfig } from '../config.js'
import { AUTH_COOKIE_NAME } from './auth.js'

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function normalizeOrigin(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return ''
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    return parsed.origin
  } catch {
    return ''
  }
}

function isProductionEnv() {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)
}

export function buildTrustedOrigins(req) {
  const cfg = getConfig()
  const trusted = new Set(cfg.allowedOrigins.map((o) => normalizeOrigin(o)).filter(Boolean))

  if (process.env.VERCEL_URL) {
    const vercelOrigin = normalizeOrigin(`https://${process.env.VERCEL_URL}`)
    if (vercelOrigin) trusted.add(vercelOrigin)
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    const prodOrigin = normalizeOrigin(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
    if (prodOrigin) trusted.add(prodOrigin)
  }

  // In non-production local environments, allow localhost/127.0.0.1 Vite & test origins
  if (!isProductionEnv()) {
    trusted.add('http://localhost:3000')
    trusted.add('http://127.0.0.1:3000')
    trusted.add('http://localhost:4173')
    trusted.add('http://127.0.0.1:4173')
    trusted.add('http://localhost:5173')
    trusted.add('http://127.0.0.1:5173')
    const host = req?.get?.('host')
    if (host && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
      trusted.add(`http://${host}`)
    }
  }

  return trusted
}

export function corsMiddleware(req, res, next) {
  const originHeader = req.get('origin')
  if (!originHeader) {
    if (req.method === 'OPTIONS') {
      return res.status(204).end()
    }
    return next()
  }

  const normalizedOrigin = normalizeOrigin(originHeader)
  const trustedOrigins = buildTrustedOrigins(req)
  const isAllowed = Boolean(normalizedOrigin && trustedOrigins.has(normalizedOrigin))

  if (!isAllowed) {
    if (req.method === 'OPTIONS' || STATE_CHANGING_METHODS.has(req.method)) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(403).json({
        error: 'Cross-origin request blocked',
        requestId: req.requestId,
      })
    }
    return next()
  }

  res.setHeader('Access-Control-Allow-Origin', normalizedOrigin)
  res.setHeader('Vary', 'Origin')
  res.setHeader('Access-Control-Allow-Credentials', 'true')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Protect, X-Requested-With')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }
  return next()
}

export function csrfProtectionMiddleware(req, res, next) {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return next()
  }

  const trustedOrigins = buildTrustedOrigins(req)
  const originHeader = req.get('origin')
  const refererHeader = req.get('referer')

  if (originHeader) {
    const origin = normalizeOrigin(originHeader)
    if (!origin || !trustedOrigins.has(origin)) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(403).json({
        error: 'Invalid request origin',
        requestId: req.requestId,
      })
    }
  } else if (refererHeader) {
    const refererOrigin = normalizeOrigin(refererHeader)
    if (!refererOrigin || !trustedOrigins.has(refererOrigin)) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(403).json({
        error: 'Invalid request referer',
        requestId: req.requestId,
      })
    }
  }

  // Require an explicit non-form signal (X-CSRF-Protect or JSON content-type) for cookie-authenticated mutations
  const hasAuthCookie = Boolean(req.cookies?.[AUTH_COOKIE_NAME])
  if (hasAuthCookie) {
    const hasCsrfHeader = req.get('x-csrf-protect') === '1'
    const isJson = Boolean(req.is('application/json'))
    if (!hasCsrfHeader && !isJson) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(403).json({
        error: 'Missing CSRF protection header',
        requestId: req.requestId,
      })
    }
  }

  return next()
}

export function noStorePrivateMiddleware(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store, private')
  res.setHeader('Pragma', 'no-cache')
  return next()
}
