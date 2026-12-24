import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { getConfig } from '../config.js'
import {
  createSharedRateLimiter,
  hasExpiringMarker,
  resetRateLimitKey,
  setExpiringMarker,
} from '../utils/rateLimit.js'

export const AUTH_COOKIE_NAME = 'auth_token'
export const JWT_EXPIRES_IN = '12h'
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000
export const SESSION_TOKEN_VERSION = 2
export const JWT_ISSUER = 'bj-rental-hub-api'
export const JWT_AUDIENCE = 'bj-rental-hub-owner'
export const LOGIN_WINDOW_MS = 15 * 60 * 1000
export const LOGIN_IP_MAX_ATTEMPTS = 10
export const LOGIN_PAIR_MAX_ATTEMPTS = 5

function shouldUseSecureCookie() {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)
}

export function getCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: shouldUseSecureCookie(),
    path: '/',
  }
}

export function getClearCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: shouldUseSecureCookie(),
    path: '/',
  }
}

function hashTokenId(jti) {
  return crypto.createHash('sha256').update(String(jti)).digest('hex')
}

function revokedJwtKey(jti) {
  return `revoked_jwt:${hashTokenId(jti)}`
}

function activeSessionKey(jti) {
  return `admin_session:${hashTokenId(jti)}`
}

export async function registerActiveSession(jti, ttlMs = SESSION_TTL_MS) {
  if (!jti) return false
  return setExpiringMarker(activeSessionKey(jti), ttlMs)
}

export async function isSessionActive(jti) {
  if (!jti) return false
  return hasExpiringMarker(activeSessionKey(jti))
}

export async function revokeTokenByJti(jti, expSeconds) {
  if (!jti) return
  const nowSec = Math.floor(Date.now() / 1000)
  const remainingMs = expSeconds ? Math.max(60_000, (expSeconds - nowSec) * 1000) : SESSION_TTL_MS
  await setExpiringMarker(revokedJwtKey(jti), remainingMs)
}

export async function invalidateSession(jti, expSeconds) {
  if (!jti) return
  await Promise.all([
    resetRateLimitKey(activeSessionKey(jti)),
    revokeTokenByJti(jti, expSeconds),
  ])
}

export async function isTokenRevoked(jti) {
  if (!jti) return true
  return hasExpiringMarker(revokedJwtKey(jti))
}

export const loginRateLimiter = createSharedRateLimiter({
  scope: 'login',
  limit: LOGIN_IP_MAX_ATTEMPTS,
  windowMs: LOGIN_WINDOW_MS,
  failClosed: true,
  message: 'Too many login attempts. Please try again later.',
})

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME]
  const send401 = () => {
    res.setHeader('Cache-Control', 'no-store, private')
    res.setHeader('Pragma', 'no-cache')
    return res.status(401).json({
      error: 'Authentication required',
      requestId: req.requestId,
    })
  }

  if (!token || typeof token !== 'string') {
    return send401()
  }

  const { jwtSecret, ownerEmail } = getConfig()
  if (!jwtSecret) {
    return send401()
  }

  try {
    const payload = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    })
    if (
      payload?.sub !== 'owner' ||
      payload?.role !== 'owner' ||
      payload?.ver !== SESSION_TOKEN_VERSION ||
      !payload?.jti ||
      !payload?.email ||
      (ownerEmail && payload.email !== ownerEmail)
    ) {
      return send401()
    }

    const [revoked, active] = await Promise.all([
      isTokenRevoked(payload.jti),
      isSessionActive(payload.jti),
    ])
    if (revoked || !active) {
      return send401()
    }

    req.user = {
      email: payload.email,
      role: payload.role,
    }
    req.authSession = {
      jti: payload.jti,
      exp: payload.exp,
    }
    return next()
  } catch {
    return send401()
  }
}
