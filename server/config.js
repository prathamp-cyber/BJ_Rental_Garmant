import { SITE_ORIGIN as DEFAULT_SITE_ORIGIN } from '../src/config/shop.js'

const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const DEFAULT_ALLOWED_ORIGINS = [DEFAULT_SITE_ORIGIN].filter(Boolean)

let lastLoggedConfigKey = ''

function stripWrappingQuotes(raw) {
  let s = String(raw ?? '').trim()
  if (
    (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) ||
    (s.length >= 2 && s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim()
  }
  return s
}

function validateDatabaseUrl(rawEnv) {
  const cleaned = stripWrappingQuotes(rawEnv)
  if (!cleaned) {
    return { valid: false, value: '', reason: 'missing' }
  }
  if (/^psql\b/i.test(cleaned)) {
    return { valid: false, value: '', reason: 'psql_prefix' }
  }
  try {
    const parsed = new URL(cleaned)
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return { valid: false, value: '', reason: 'invalid_scheme' }
    }
    if (!parsed.hostname) {
      return { valid: false, value: '', reason: 'missing_host' }
    }
    return { valid: true, value: cleaned, reason: null }
  } catch {
    return { valid: false, value: '', reason: 'invalid_url' }
  }
}

function validateHttpUrl(rawEnv) {
  const cleaned = stripWrappingQuotes(rawEnv).replace(/\/+$/, '')
  if (!cleaned) return ''
  try {
    const parsed = new URL(cleaned)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return cleaned
    }
  } catch {
    // fall through
  }
  return ''
}

const WEAK_JWT_PATTERNS =
  /^(?:changeme|secret|dev[-_]?secret|jwt[-_]?secret|password|123456|test)+$|change[-_]?me|replace[-_]?me|your[-_]?jwt[-_]?secret|placeholder/i

function isStrongJwtSecret(secret) {
  if (!secret || secret.length < 32) return false
  if (WEAK_JWT_PATTERNS.test(secret)) return false
  // Reject trivial single-character or ultra-low-variety secrets
  return new Set(secret).size >= 8
}

function parseAllowedOrigins(rawEnv) {
  return String(rawEnv || '')
    .split(',')
    .map((item) => validateHttpUrl(item))
    .filter(Boolean)
}

export function getConfig() {
  const dbCheck = validateDatabaseUrl(process.env.DATABASE_URL)
  const jwtSecret = stripWrappingQuotes(process.env.JWT_SECRET)
  const ownerEmail = stripWrappingQuotes(process.env.OWNER_EMAIL)
  const ownerPasswordHash = stripWrappingQuotes(process.env.OWNER_PASSWORD_HASH)
  const ownerTotpSecret = stripWrappingQuotes(process.env.OWNER_TOTP_SECRET).replace(/\s+/g, '').toUpperCase()

  const imagekitPublicKey = stripWrappingQuotes(process.env.IMAGEKIT_PUBLIC_KEY)
  const imagekitPrivateKey = stripWrappingQuotes(process.env.IMAGEKIT_PRIVATE_KEY)
  const imagekitUrlEndpoint = validateHttpUrl(process.env.IMAGEKIT_URL_ENDPOINT)
  const siteOrigin = validateHttpUrl(process.env.SITE_ORIGIN || process.env.PUBLIC_SITE_ORIGIN) || DEFAULT_SITE_ORIGIN
  const envAllowedOrigins = parseAllowedOrigins(process.env.ALLOWED_ORIGINS)
  const baseAllowedOrigins =
    envAllowedOrigins.length > 0 ? envAllowedOrigins : DEFAULT_ALLOWED_ORIGINS
  const allowedOrigins = Array.from(
    new Set([siteOrigin, DEFAULT_SITE_ORIGIN, ...baseAllowedOrigins].filter(Boolean))
  )

  const issues = []
  if (!dbCheck.valid) {
    issues.push({ key: 'DATABASE_URL', reason: dbCheck.reason })
  }
  if (!jwtSecret || jwtSecret.length < 32) {
    issues.push({ key: 'JWT_SECRET', reason: jwtSecret ? 'too_short' : 'missing' })
  } else if (!isStrongJwtSecret(jwtSecret)) {
    issues.push({ key: 'JWT_SECRET', reason: 'too_weak' })
  }
  if (!ownerEmail || !EMAIL_RE.test(ownerEmail)) {
    issues.push({ key: 'OWNER_EMAIL', reason: ownerEmail ? 'invalid_email' : 'missing' })
  }
  if (!ownerPasswordHash || !BCRYPT_HASH_RE.test(ownerPasswordHash)) {
    issues.push({
      key: 'OWNER_PASSWORD_HASH',
      reason: ownerPasswordHash ? 'invalid_bcrypt_format' : 'missing',
    })
  }

  const imagekitConfigured = Boolean(
    imagekitPublicKey && imagekitPrivateKey && imagekitUrlEndpoint
  )

  return {
    ok: issues.length === 0,
    configStatus: issues.length === 0 ? 'ok' : 'incomplete',
    issues,
    missingOrInvalidVars: issues.map((i) => i.key),
    databaseUrl: dbCheck.valid ? dbCheck.value : '',
    jwtSecret,
    ownerEmail,
    ownerPasswordHash,
    ownerTotpSecret,
    mfaEnabled: Boolean(ownerTotpSecret),
    imagekitConfigured,
    imagekitPublicKey,
    imagekitPrivateKey,
    imagekitUrlEndpoint,
    siteOrigin,
    allowedOrigins,
  }
}

export function logIncompleteConfigOnce(config = getConfig()) {
  if (config.ok) {
    lastLoggedConfigKey = ''
    return
  }
  const key = config.issues.map((i) => `${i.key}:${i.reason}`).join(',')
  if (key && key !== lastLoggedConfigKey) {
    lastLoggedConfigKey = key
    // Never log env values — variable names and reasons only
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'config_incomplete',
        variables: config.issues,
      })
    )
  }
}

export function resetConfigLogCacheForTest() {
  lastLoggedConfigKey = ''
}
