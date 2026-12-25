import crypto from 'node:crypto'
import { getConfig } from '../config.js'
import { extractErrorCode, getPool } from '../db.js'

const DB_RATE_LIMIT_TIMEOUT_MS = 4000
const DB_RATE_LIMIT_FAIL_CLOSED_TIMEOUT_MS = 5000
const CLEANUP_PROBABILITY = 0.01
const CLEANUP_LIMIT = 500
const MAX_MEMORY_BUCKETS = 2000

const memoryBuckets = new Map()

function getHmacKey() {
  const { jwtSecret } = getConfig()
  const baseSecret = jwtSecret || 'fallback-rate-limit-key-material'
  return crypto.createHash('sha256').update(`${baseSecret}:rate-limit-hmac-v1`).digest()
}

export function hmacIdentifier(rawValue) {
  const normalized = String(rawValue ?? '').trim().toLowerCase()
  return crypto.createHmac('sha256', getHmacKey()).update(normalized).digest('hex')
}

export function extractClientIp(req) {
  return String(req?.ip || req?.socket?.remoteAddress || 'unknown').trim()
}

export function ipRateLimitKey(scope, ip) {
  return `${scope}:ip:${hmacIdentifier(ip)}`
}

export function pairRateLimitKey(scope, ip, email) {
  return `${scope}:pair:${hmacIdentifier(ip)}:${hmacIdentifier(email)}`
}

export function userRateLimitKey(scope, userIdentifier) {
  return `${scope}:user:${hmacIdentifier(userIdentifier)}`
}

function pruneMemoryBuckets(nowMs) {
  if (memoryBuckets.size < MAX_MEMORY_BUCKETS) return
  for (const [k, entry] of memoryBuckets.entries()) {
    if (entry.resetAtMs <= nowMs) {
      memoryBuckets.delete(k)
    }
    if (memoryBuckets.size < MAX_MEMORY_BUCKETS * 0.75) return
  }
  while (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    const oldestKey = memoryBuckets.keys().next().value
    if (!oldestKey) break
    memoryBuckets.delete(oldestKey)
  }
}

function hitMemory(key, limit, windowMs) {
  const nowMs = Date.now()
  pruneMemoryBuckets(nowMs)

  const current = memoryBuckets.get(key)
  if (!current || current.resetAtMs <= nowMs) {
    memoryBuckets.set(key, { count: 1, resetAtMs: nowMs + windowMs })
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: 0,
    }
  }

  current.count += 1
  if (current.count > limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAtMs - nowMs) / 1000))
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - current.count),
    retryAfterSeconds: 0,
  }
}

async function runQueryWithTimeout(sql, params, timeoutMs = DB_RATE_LIMIT_TIMEOUT_MS) {
  const pool = getPool()
  let timer = null
  const queryPromise = pool.query(sql, params)
  // Avoid unhandled rejections if timeout wins the race
  queryPromise.catch(() => {})

  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Rate limit query timed out after ${timeoutMs}ms`)
      err.code = 'ETIMEDOUT'
      reject(err)
    }, timeoutMs)
    timer.unref?.()
  })

  try {
    return await Promise.race([queryPromise, timeoutPromise])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function maybeRunOpportunisticCleanup() {
  if (Math.random() >= CLEANUP_PROBABILITY) return
  runQueryWithTimeout(
    `DELETE FROM rate_limits
     WHERE key IN (
       SELECT key
       FROM rate_limits
       WHERE reset_at < clock_timestamp() - interval '1 day'
       LIMIT $1
     )`,
    [CLEANUP_LIMIT],
    DB_RATE_LIMIT_TIMEOUT_MS
  ).catch((err) => {
    console.warn(
      JSON.stringify({
        level: 'warn',
        event: 'rate_limit_cleanup_failed',
        pgCode: extractErrorCode(err),
        message: err?.message || 'Cleanup failed',
      })
    )
  })
}

const ATOMIC_HIT_SQL = `
  INSERT INTO rate_limits (key, count, window_start, reset_at)
  VALUES ($1, 1, clock_timestamp(), clock_timestamp() + ($2::bigint * interval '1 millisecond'))
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
          WHEN rate_limits.reset_at <= clock_timestamp() THEN 1
          ELSE rate_limits.count + 1
        END,
        window_start = CASE
          WHEN rate_limits.reset_at <= clock_timestamp() THEN clock_timestamp()
          ELSE rate_limits.window_start
        END,
        reset_at = CASE
          WHEN rate_limits.reset_at <= clock_timestamp() THEN clock_timestamp() + ($2::bigint * interval '1 millisecond')
          ELSE rate_limits.reset_at
        END
  RETURNING count, reset_at, EXTRACT(EPOCH FROM (reset_at - clock_timestamp())) AS retry_seconds
`

export async function hit(key, limit, windowMs, { failClosed = false } = {}) {
  const safeLimit = Math.max(1, Number(limit) || 1)
  const safeWindowMs = Math.max(100, Number(windowMs) || 60000)
  const memResult = hitMemory(key, safeLimit, safeWindowMs)

  if (!memResult.allowed) {
    return memResult
  }

  try {
    const res = await runQueryWithTimeout(
      ATOMIC_HIT_SQL,
      [key, Math.trunc(safeWindowMs)],
      failClosed ? DB_RATE_LIMIT_FAIL_CLOSED_TIMEOUT_MS : DB_RATE_LIMIT_TIMEOUT_MS
    )

    maybeRunOpportunisticCleanup()

    const row = res.rows?.[0]
    const count = Number(row?.count ?? 1)
    if (count > safeLimit) {
      const retryAfterSeconds = Math.max(1, Math.ceil(Number(row?.retry_seconds ?? 1)))
      return {
        allowed: false,
        count,
        remaining: 0,
        retryAfterSeconds,
      }
    }

    return {
      allowed: true,
      count,
      remaining: Math.max(0, safeLimit - count),
      retryAfterSeconds: 0,
    }
  } catch (err) {
    const pgCode = extractErrorCode(err)
    const isMissingTable = pgCode === '42P01'
    console[isMissingTable || failClosed ? 'error' : 'warn'](
      JSON.stringify({
        level: isMissingTable || failClosed ? 'error' : 'warn',
        event: isMissingTable
          ? 'rate_limit_table_missing'
          : failClosed
            ? 'rate_limit_db_fail_closed'
            : 'rate_limit_db_fail_open',
        keyPrefix: String(key).split(':').slice(0, 2).join(':'),
        pgCode: pgCode ? String(pgCode) : null,
        message: err?.message || 'Rate limit DB query failed',
        ...(isMissingTable
          ? {
              hint: 'Table public.rate_limits does not exist on the connected database. Run `npm run db:setup` (or check DATABASE_URL).',
            }
          : {}),
      })
    )
    if (failClosed) {
      return {
        allowed: false,
        storeUnavailable: true,
        remaining: 0,
        retryAfterSeconds: 15,
      }
    }
    // Fail open only for non-critical endpoints on DB errors, timeouts, or missing table
    return {
      allowed: true,
      count: 1,
      remaining: memResult.remaining,
      retryAfterSeconds: 0,
      failOpen: true,
    }
  }
}

export async function setExpiringMarker(key, ttlMs) {
  const safeTtlMs = Math.max(1000, Math.trunc(Number(ttlMs) || 60000))
  memoryBuckets.set(key, { count: 1, resetAtMs: Date.now() + safeTtlMs })
  try {
    await runQueryWithTimeout(
      `INSERT INTO rate_limits (key, count, window_start, reset_at)
       VALUES ($1, 1, clock_timestamp(), clock_timestamp() + ($2::bigint * interval '1 millisecond'))
       ON CONFLICT (key) DO UPDATE
         SET count = 1,
             window_start = clock_timestamp(),
             reset_at = clock_timestamp() + ($2::bigint * interval '1 millisecond')`,
      [key, safeTtlMs],
      DB_RATE_LIMIT_TIMEOUT_MS
    )
    return true
  } catch (err) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        event: 'security_marker_write_failed',
        keyPrefix: String(key).split(':').slice(0, 2).join(':'),
        pgCode: extractErrorCode(err) ? String(extractErrorCode(err)) : null,
        message: err?.message || 'Marker write failed',
      })
    )
    return false
  }
}

export async function hasExpiringMarker(key) {
  const mem = memoryBuckets.get(key)
  if (mem && mem.resetAtMs > Date.now()) {
    return true
  }
  try {
    const res = await runQueryWithTimeout(
      `SELECT 1 FROM rate_limits WHERE key = $1 AND reset_at > clock_timestamp() LIMIT 1`,
      [key],
      DB_RATE_LIMIT_TIMEOUT_MS
    )
    if (res.rows.length > 0) {
      memoryBuckets.set(key, { count: 1, resetAtMs: Date.now() + 60_000 })
      return true
    }
    return false
  } catch {
    return Boolean(mem && mem.resetAtMs > Date.now())
  }
}

export async function resetRateLimitKey(key) {
  if (!key) return
  memoryBuckets.delete(key)
  try {
    await runQueryWithTimeout(
      `DELETE FROM rate_limits WHERE key = $1`,
      [key],
      DB_RATE_LIMIT_TIMEOUT_MS
    )
  } catch (err) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        event: 'rate_limit_reset_failed',
        keyPrefix: String(key).split(':').slice(0, 2).join(':'),
        pgCode: extractErrorCode(err) ? String(extractErrorCode(err)) : null,
        message: err?.message || 'Rate limit reset failed',
      })
    )
  }
}

export function clearMemoryRateLimits() {
  memoryBuckets.clear()
}

export function sendRateLimitResponse(res, req, retryAfterSeconds, message) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Retry-After', String(Math.max(1, retryAfterSeconds || 1)))
  return res.status(429).json({
    error: message,
    requestId: req?.requestId,
  })
}

export function createSharedRateLimiter({ scope, limit, windowMs, message, getKey, failClosed = false }) {
  return async function sharedRateLimitMiddleware(req, res, next) {
    try {
      const key = getKey ? getKey(req) : ipRateLimitKey(scope, extractClientIp(req))
      const result = await hit(key, limit, windowMs, { failClosed })
      if (!result.allowed) {
        if (result.storeUnavailable) {
          res.setHeader('Cache-Control', 'no-store')
          res.setHeader('Retry-After', String(result.retryAfterSeconds || 15))
          return res.status(503).json({
            error: 'Authentication protection store is temporarily unavailable. Please retry shortly.',
            requestId: req?.requestId,
          })
        }
        return sendRateLimitResponse(res, req, result.retryAfterSeconds, message)
      }
      return next()
    } catch {
      if (failClosed) {
        res.setHeader('Cache-Control', 'no-store')
        return res.status(503).json({
          error: 'Service temporarily unavailable. Please try again shortly.',
          requestId: req?.requestId,
        })
      }
      return next()
    }
  }
}
