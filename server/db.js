import ws from 'ws'
import { Pool, neonConfig } from '@neondatabase/serverless'
import { getConfig } from './config.js'

// Configure WebSocket transport for interactive transactions in Node / Vercel serverless runtimes
neonConfig.webSocketConstructor = ws

const STATEMENT_TIMEOUT_MS = 15000
const RETRY_BASE_MS = 200
const RETRY_MAX_MS = 800
const READ_RETRY_ATTEMPTS = 3

const TRANSIENT_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'EPIPE',
  '57P01',
  '53300',
])

const NON_READ_KEYWORDS_RE =
  /\b(?:INSERT|UPDATE|DELETE|MERGE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE|COPY|LOCK|CALL|DO|FOR\s+UPDATE|nextval|setval)\b/i

let poolInstance = null
let poolConnectionString = ''

export function extractErrorCode(err) {
  return (
    err?.code ||
    err?.error?.code ||
    err?.cause?.code ||
    err?.errno ||
    err?.error?.errno ||
    null
  )
}

export function isTransientConnectionError(err) {
  if (!err) return false
  const code = String(extractErrorCode(err) || '').toUpperCase()
  if (TRANSIENT_CODES.has(code) || code.startsWith('08')) {
    return true
  }

  const nestedMsg = [err?.message, err?.error?.message, err?.cause?.message]
    .filter(Boolean)
    .join(' ')
  return /(?:ECONNRESET|ETIMEDOUT|ECONNREFUSED|EPIPE|Connection terminated|timeout exceeded when trying to connect|WebSocket was closed|57P01|53300|08\d{3})/i.test(
    nestedMsg
  )
}

function stripLeadingSqlComments(sql) {
  let s = String(sql || '')
  while (true) {
    s = s.trimStart()
    if (s.startsWith('--')) {
      const nl = s.indexOf('\n')
      s = nl === -1 ? '' : s.slice(nl + 1)
    } else if (s.startsWith('/*')) {
      const end = s.indexOf('*/')
      s = end === -1 ? '' : s.slice(end + 2)
    } else {
      break
    }
  }
  return s
}

export function isReadOnlyQuery(sql) {
  const stripped = stripLeadingSqlComments(sql)
  if (!/^(?:SELECT|WITH)\b/i.test(stripped)) {
    return false
  }
  return !NON_READ_KEYWORDS_RE.test(stripped)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function computeJitteredBackoffMs() {
  return RETRY_BASE_MS + Math.floor(Math.random() * (RETRY_MAX_MS - RETRY_BASE_MS + 1))
}

export function getPool() {
  const { databaseUrl } = getConfig()
  if (!databaseUrl) {
    const err = new Error('DATABASE_URL is not configured or invalid')
    err.code = 'ECONNREFUSED'
    throw err
  }

  if (poolInstance && poolConnectionString !== databaseUrl) {
    const oldPool = poolInstance
    poolInstance = null
    poolConnectionString = ''
    oldPool.end().catch(() => {})
  }

  if (!poolInstance) {
    poolConnectionString = databaseUrl
    poolInstance = new Pool({
      connectionString: databaseUrl,
      max: 10,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 15000,
    })

    poolInstance.on('connect', (client) => {
      client.on('error', (err) => {
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'pg_client_error',
            code: extractErrorCode(err),
            message: err?.message || String(err),
          })
        )
      })
      client.query(`SET statement_timeout = ${STATEMENT_TIMEOUT_MS}`).catch(() => {})
    })

    poolInstance.on('error', (err) => {
      // Log and never throw from background pool error listener
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'pg_pool_error',
          code: extractErrorCode(err),
          message: err?.message || String(err),
        })
      )
    })
  }

  return poolInstance
}

export async function query(text, params = [], options = {}) {
  const shouldRetry =
    options.retry !== false && (options.readOnly ?? isReadOnlyQuery(text))
  const maxAttempts = shouldRetry ? READ_RETRY_ATTEMPTS : 1

  let lastErr
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const pool = getPool()
      return await pool.query(text, params)
    } catch (err) {
      lastErr = err
      if (attempt < maxAttempts && isTransientConnectionError(err)) {
        await sleep(computeJitteredBackoffMs())
        continue
      }
      throw err
    }
  }
  throw lastErr
}

export async function withTransaction(callback) {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    await client.query(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`)
    const result = await callback(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    try {
      await client.query('ROLLBACK')
    } catch {
      // Ignore rollback failures so original error propagates
    }
    throw err
  } finally {
    client.release()
  }
}

export async function pingDatabaseWithTimeout(timeoutMs = 3000) {
  let timer = null
  try {
    const pool = getPool()
    const queryPromise = (async () => {
      await pool.query('SELECT 1')
      const migRes = await pool
        .query(
          `SELECT version
           FROM schema_migrations
           ORDER BY applied_at DESC, version DESC
           LIMIT 1`
        )
        .catch(() => ({ rows: [] }))
      return {
        db: 'up',
        latestMigration: migRes.rows[0]?.version || null,
      }
    })()

    // Prevent late unhandled rejection if the timeout wins the race
    queryPromise.catch(() => {})

    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const timeoutErr = new Error('Health check database ping timed out')
        timeoutErr.code = 'ETIMEDOUT'
        reject(timeoutErr)
      }, timeoutMs)
      timer.unref?.()
    })

    return await Promise.race([queryPromise, timeoutPromise])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function closePool() {
  if (poolInstance) {
    const p = poolInstance
    poolInstance = null
    poolConnectionString = ''
    await p.end()
  }
}
