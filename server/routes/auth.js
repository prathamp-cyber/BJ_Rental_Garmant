import crypto from 'node:crypto'
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { getConfig } from '../config.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import {
  AUTH_COOKIE_NAME,
  JWT_AUDIENCE,
  JWT_EXPIRES_IN,
  JWT_ISSUER,
  LOGIN_PAIR_MAX_ATTEMPTS,
  LOGIN_WINDOW_MS,
  SESSION_TOKEN_VERSION,
  getClearCookieOptions,
  getCookieOptions,
  invalidateSession,
  loginRateLimiter,
  registerActiveSession,
  requireAuth,
} from '../middleware/auth.js'
import {
  extractClientIp,
  hasExpiringMarker,
  hit,
  hmacIdentifier,
  pairRateLimitKey,
  resetRateLimitKey,
  sendRateLimitResponse,
  setExpiringMarker,
} from '../utils/rateLimit.js'
import { isCommonWeakPassword } from '../utils/passwords.js'
import { verifyTotpCode } from '../utils/totp.js'

const router = Router()

const EMAIL_FORMAT_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email is required')
    .max(254, 'Please enter a valid email address')
    .regex(EMAIL_FORMAT_RE, 'Please enter a valid email address'),
  password: z.string().min(1, 'Password is required').max(200),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be 6 digits')
    .optional(),
})

function timingSafeEqualStrings(a, b) {
  const bufA = Buffer.from(String(a), 'utf8')
  const bufB = Buffer.from(String(b), 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

// Dummy bcrypt hash used alongside a constant-time floor so failures never reveal whether OWNER_EMAIL exists
const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO9u6Q7aV6zY2J6x7wH2hN4J1Y8q9Z1eS'
const BASE_AUTH_FAILURE_MS = 450
const MAX_PROGRESSIVE_FAILURE_MS = 2000

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function padFailureTiming(verifyStartNs, attemptCount = 1) {
  const targetMs = Math.min(
    MAX_PROGRESSIVE_FAILURE_MS,
    BASE_AUTH_FAILURE_MS * Math.max(1, Number(attemptCount) || 1)
  )
  const elapsedMs = Number((process.hrtime.bigint() - verifyStartNs) / 1000000n)
  const remainingMs = targetMs - elapsedMs
  if (remainingMs > 0) {
    await sleep(remainingMs)
  }
}

router.post(
  '/login',
  loginRateLimiter,
  asyncHandler(async (req, res) => {
    const { email, password, totpCode } = loginSchema.parse(req.body)
    const submittedEmail = email
    const clientIp = extractClientIp(req)
    // Hash lowercased email for rate-limit bucketing so attackers cannot bypass lockout via casing variants
    const pairKey = pairRateLimitKey('login', clientIp, submittedEmail.toLowerCase())

    const pairLimit = await hit(pairKey, LOGIN_PAIR_MAX_ATTEMPTS, LOGIN_WINDOW_MS, {
      failClosed: true,
    })
    if (!pairLimit.allowed) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          event: pairLimit.storeUnavailable ? 'auth_login_store_unavailable' : 'auth_login_locked',
          requestId: req.requestId,
          ipHash: hmacIdentifier(clientIp).slice(0, 16),
        })
      )
      if (pairLimit.storeUnavailable) {
        res.setHeader('Cache-Control', 'no-store')
        return res.status(503).json({
          error: 'Authentication service is temporarily unavailable. Please try again shortly.',
          requestId: req.requestId,
        })
      }
      return sendRateLimitResponse(
        res,
        req,
        pairLimit.retryAfterSeconds,
        'Too many failed login attempts for this account from your network. Please try again later.'
      )
    }

    const verifyStartNs = process.hrtime.bigint()
    const {
      ownerEmail,
      ownerPasswordHash: ownerHash,
      ownerTotpSecret,
      mfaEnabled,
      jwtSecret,
    } = getConfig()

    const emailMatches =
      Boolean(ownerEmail) && timingSafeEqualStrings(submittedEmail, ownerEmail)
    const passwordMatches = await bcrypt.compare(
      password,
      emailMatches && ownerHash ? ownerHash : DUMMY_BCRYPT_HASH
    )

    if (!emailMatches || !ownerHash || !passwordMatches) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          event: 'auth_login_failed',
          requestId: req.requestId,
          ipHash: hmacIdentifier(clientIp).slice(0, 16),
          attempt: pairLimit.count || 1,
        })
      )
      await padFailureTiming(verifyStartNs, pairLimit.count || 1)
      throw new AppError(401, 'Invalid email or password. Please check your credentials and try again.')
    }

    // Optional TOTP second factor when OWNER_TOTP_SECRET is configured
    if (mfaEnabled) {
      if (!totpCode) {
        res.setHeader('Cache-Control', 'no-store, private')
        return res.status(200).json({ mfaRequired: true })
      }
      const { valid, step } = verifyTotpCode(ownerTotpSecret, totpCode)
      const stepMarkerKey = step !== null ? `totp_used:${hmacIdentifier(String(step))}` : null
      const alreadyUsed = stepMarkerKey ? await hasExpiringMarker(stepMarkerKey) : false

      if (!valid || alreadyUsed) {
        console.warn(
          JSON.stringify({
            level: 'warn',
            event: 'auth_mfa_failed',
            requestId: req.requestId,
            ipHash: hmacIdentifier(clientIp).slice(0, 16),
            replayed: alreadyUsed,
          })
        )
        await padFailureTiming(verifyStartNs, pairLimit.count || 1)
        throw new AppError(401, 'Invalid verification code')
      }

      if (stepMarkerKey) {
        await setExpiringMarker(stepMarkerKey, 90_000)
      }
    }

    await resetRateLimitKey(pairKey)

    const warnings = []
    if (isCommonWeakPassword(password)) {
      warnings.push('weak_password')
      console.warn(
        JSON.stringify({
          level: 'warn',
          event: 'weak_password_login',
          requestId: req.requestId,
          user: ownerEmail,
        })
      )
    }

    const jti = crypto.randomUUID()
    const sessionRegistered = await registerActiveSession(jti)
    if (!sessionRegistered) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(503).json({
        error: 'Authentication service is temporarily unavailable. Please try again shortly.',
        requestId: req.requestId,
      })
    }

    const token = jwt.sign(
      { sub: 'owner', email: ownerEmail, role: 'owner', jti, ver: SESSION_TOKEN_VERSION },
      jwtSecret,
      {
        algorithm: 'HS256',
        expiresIn: JWT_EXPIRES_IN,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      }
    )

    res.setHeader('Cache-Control', 'no-store, private')
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions())
    return res.status(200).json({
      user: {
        email: ownerEmail,
        role: 'owner',
      },
      ...(warnings.length > 0 ? { warnings } : {}),
    })
  })
)

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[AUTH_COOKIE_NAME]
    const { jwtSecret } = getConfig()
    if (token && jwtSecret) {
      try {
        const payload = jwt.verify(token, jwtSecret, {
          algorithms: ['HS256'],
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
          ignoreExpiration: true,
        })
        if (payload?.jti) {
          await invalidateSession(payload.jti, payload.exp)
        }
      } catch {
        // Ignore invalid token during logout, still clear cookie
      }
    }
    res.setHeader('Cache-Control', 'no-store, private')
    res.clearCookie(AUTH_COOKIE_NAME, getClearCookieOptions())
    return res.status(200).json({ ok: true })
  })
)

router.get('/me', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private')
  return res.status(200).json({ user: req.user })
})

export default router
