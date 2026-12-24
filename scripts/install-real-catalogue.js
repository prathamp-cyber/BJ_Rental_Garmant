import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import { assertNoCliPassword, confirmWriteOrExit, printTargetBanner } from './utils/scriptSafety.js'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

assertNoCliPassword()

const CATALOGUE_PATH = path.resolve(process.cwd(), 'config', 'catalogue.json')
const CATALOGUE = JSON.parse(fs.readFileSync(CATALOGUE_PATH, 'utf8'))

const DEFAULT_REAL_TAGLINE = CATALOGUE.map((item) => {
  if (item.name === 'Bow Tie') return 'Bow Ties'
  if (item.name === 'Tie') return 'Ties'
  return item.name
}).join(' · ')

const OUTDATED_TERMS_RE =
  /(?:sherwani|jodhpuri|indo[- ]?western|\bindo\b|western|blazer|kurta|waistcoat|lehenga|bandhgala|\brent(?:al|als|ing|ed)?\b)/i

function hasFlag(flag) {
  return process.argv.slice(2).includes(flag)
}

async function apiFetch(baseUrl, pathname, { method = 'GET', body, cookie } = {}) {
  const headers = {}
  if (cookie) headers.Cookie = cookie
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  let parsed = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }

  return { response, parsed, text }
}

async function loginAdmin(baseUrl, email, password) {
  const { response, parsed } = await apiFetch(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { email, password },
  })
  if (!response.ok) {
    throw new Error(parsed?.error || `Admin login failed (${response.status})`)
  }

  const getSetCookie =
    typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : []
  const rawSetCookie =
    getSetCookie.length > 0 ? getSetCookie.join('; ') : response.headers.get('set-cookie') || ''
  const cookieHeader = rawSetCookie
    .split(',')
    .map((part) => part.split(';')[0].trim())
    .filter(Boolean)
    .join('; ')

  if (!cookieHeader) {
    throw new Error('Login succeeded but no session cookie was returned.')
  }
  return cookieHeader
}

async function fetchAllPieces(baseUrl, cookie) {
  const items = []
  let page = 1
  let totalPages = 1
  do {
    const { response, parsed } = await apiFetch(
      baseUrl,
      `/api/pieces?page=${page}&pageSize=100&includeArchived=true`,
      { cookie }
    )
    if (!response.ok) {
      throw new Error(parsed?.error || `Failed to list pieces (${response.status})`)
    }
    const batch = Array.isArray(parsed?.data) ? parsed.data : []
    items.push(...batch)
    totalPages = Number(parsed?.meta?.totalPages || 1)
    page += 1
  } while (page <= totalPages)
  return items
}

async function main() {
  const executeFlag = hasFlag('--execute')
  const forceFlag = hasFlag('--force')
  const explicitDryRun = hasFlag('--dry-run')
  const isDryRun = explicitDryRun || (!executeFlag && !forceFlag)

  const baseUrl = String(process.env.API_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '')
  const ownerEmail = String(process.env.OWNER_EMAIL || '').trim()
  const ownerPassword = String(process.env.OWNER_PASSWORD_PLAIN || '')

  if (!ownerEmail || !ownerPassword) {
    console.error(
      '[catalogue:install] OWNER_EMAIL and OWNER_PASSWORD_PLAIN environment variables are required.'
    )
    process.exit(1)
  }

  if (isDryRun) {
    printTargetBanner({ scriptName: 'catalogue:install', baseUrl })
    console.log('[catalogue:install] Mode                  : DRY RUN (pass --execute or --force to apply)')
  } else {
    await confirmWriteOrExit({ scriptName: 'catalogue:install', baseUrl, force: forceFlag })
  }

  const cookie = await loginAdmin(baseUrl, ownerEmail, ownerPassword)
  const existingPieces = await fetchAllPieces(baseUrl, cookie)
  const existingNamesLower = new Set(
    existingPieces.map((p) => String(p.name || '').trim().toLowerCase())
  )

  const summary = {
    created: [],
    skipped: [],
    siteSettingsChanges: {},
    failed: [],
  }

  for (const entry of CATALOGUE) {
    const lowerName = entry.name.toLowerCase()
    if (existingNamesLower.has(lowerName)) {
      summary.skipped.push(entry.name)
      continue
    }

    if (isDryRun) {
      summary.created.push(`${entry.name} (dry-run preview)`)
      continue
    }

    const { response, parsed } = await apiFetch(baseUrl, '/api/pieces', {
      method: 'POST',
      cookie,
      body: {
        name: entry.name,
        category: entry.category,
        size: 'Free size',
        rent_price: 0,
        listing_type: 'sale',
        is_published: false,
        public_description: null,
        status: 'available',
      },
    })

    if (response.ok) {
      summary.created.push(entry.name)
      existingNamesLower.add(lowerName)
    } else {
      summary.failed.push({
        item: entry.name,
        error: parsed?.error || `HTTP ${response.status}`,
      })
    }
  }

  const settingsRes = await apiFetch(baseUrl, '/api/site-settings', { cookie })
  if (!settingsRes.response.ok) {
    summary.failed.push({
      item: 'GET /api/site-settings',
      error: settingsRes.parsed?.error || `HTTP ${settingsRes.response.status}`,
    })
  } else {
    const current = settingsRes.parsed?.data || {}
    const updates = {}

    if (OUTDATED_TERMS_RE.test(String(current.tagline || ''))) {
      updates.tagline = DEFAULT_REAL_TAGLINE
    }
    for (const field of ['about_text', 'hero_fallback_headline', 'hero_fallback_subtext']) {
      if (OUTDATED_TERMS_RE.test(String(current[field] || ''))) {
        updates[field] = ''
      }
    }

    if (Object.keys(updates).length > 0) {
      if (isDryRun) {
        summary.siteSettingsChanges = updates
      } else {
        const putRes = await apiFetch(baseUrl, '/api/site-settings', {
          method: 'PUT',
          cookie,
          body: updates,
        })
        if (putRes.response.ok) {
          summary.siteSettingsChanges = updates
        } else {
          summary.failed.push({
            item: 'PUT /api/site-settings',
            error: putRes.parsed?.error || `HTTP ${putRes.response.status}`,
          })
        }
      }
    }
  }

  console.log('\n[catalogue:install] Summary:')
  console.log(`  - Created (${summary.created.length}) : ${summary.created.join(', ') || 'none'}`)
  console.log(`  - Skipped (${summary.skipped.length}) : ${summary.skipped.join(', ') || 'none'}`)
  console.log(
    `  - Site settings updated : ${
      Object.keys(summary.siteSettingsChanges).length > 0
        ? JSON.stringify(summary.siteSettingsChanges)
        : 'no outdated text found'
    }`
  )
  console.log(`  - Failed (${summary.failed.length})  : ${summary.failed.length}`)
  for (const fail of summary.failed) {
    console.error(`      * ${fail.item}: ${fail.error}`)
  }

  if (summary.failed.length > 0) {
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('[catalogue:install] Failed:', err.message || err)
  process.exit(1)
})
