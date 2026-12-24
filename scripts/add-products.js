import path from 'node:path'
import dotenv from 'dotenv'
import {
  assertNoCliPassword,
  confirmWriteOrExit,
  printTargetBanner,
} from './utils/scriptSafety.js'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

assertNoCliPassword()

const TARGET_CATEGORY = 'Accessories'
const REAL_PRODUCTS = [
  'Bow Tie',
  'Tie',
  'Mojdi',
  'Mala',
  'Safa',
  'Brooch',
  'Kalgi',
]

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
  const pageSize = 100
  while (true) {
    const { response, parsed } = await apiFetch(
      baseUrl,
      `/api/pieces?page=${page}&pageSize=${pageSize}&includeArchived=true`,
      { cookie }
    )
    if (!response.ok) {
      throw new Error(parsed?.error || `Failed to list pieces (${response.status})`)
    }
    const batch = Array.isArray(parsed?.data) ? parsed.data : []
    items.push(...batch)
    const totalCount = Number(parsed?.count ?? items.length)
    if (batch.length === 0 || items.length >= totalCount) {
      break
    }
    page += 1
  }
  return items
}

async function findOrCreateAccessoriesCategory(baseUrl, cookie, isDryRun) {
  const { response, parsed } = await apiFetch(baseUrl, '/api/categories', { cookie })
  if (!response.ok) {
    throw new Error(parsed?.error || `Failed to list categories (${response.status})`)
  }
  const existing = (parsed?.data || []).find(
    (c) => String(c.name || '').trim().toLowerCase() === TARGET_CATEGORY.toLowerCase()
  )
  if (existing) {
    return { category: existing, created: false }
  }

  if (isDryRun) {
    return {
      category: { id: null, name: TARGET_CATEGORY },
      created: true,
    }
  }

  const createRes = await apiFetch(baseUrl, '/api/categories', {
    method: 'POST',
    cookie,
    body: { name: TARGET_CATEGORY },
  })
  if (!createRes.response.ok) {
    throw new Error(
      createRes.parsed?.error || `Failed to create "${TARGET_CATEGORY}" category`
    )
  }
  return { category: createRes.parsed.data, created: true }
}

async function main() {
  const executeFlag = hasFlag('--execute')
  const forceFlag = hasFlag('--force')
  const explicitDryRun = hasFlag('--dry-run')
  const isDryRun = explicitDryRun || (!executeFlag && !forceFlag)

  const baseUrl = String(process.env.API_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '')
  const ownerEmail = String(process.env.OWNER_EMAIL || '').trim()
  const ownerPassword = String(process.env.OWNER_PASSWORD_PLAIN || '')

  if (!ownerPassword) {
    console.error(
      '[catalogue:add] Refused: OWNER_PASSWORD_PLAIN environment variable is required (never pass password via CLI).'
    )
    process.exit(1)
  }
  if (!ownerEmail) {
    console.error('[catalogue:add] Refused: OWNER_EMAIL environment variable is required.')
    process.exit(1)
  }

  if (isDryRun) {
    printTargetBanner({ scriptName: 'catalogue:add', baseUrl })
    console.log('[catalogue:add] Mode                  : DRY RUN (pass --execute or --force to apply)')
  } else {
    await confirmWriteOrExit({ scriptName: 'catalogue:add', baseUrl, force: forceFlag })
  }

  const cookie = await loginAdmin(baseUrl, ownerEmail, ownerPassword)
  const { category, created: categoryCreated } = await findOrCreateAccessoriesCategory(
    baseUrl,
    cookie,
    isDryRun
  )
  const existingPieces = await fetchAllPieces(baseUrl, cookie)
  const existingNamesLower = new Set(
    existingPieces.map((p) => String(p.name || '').trim().toLowerCase())
  )

  const created = []
  const skipped = []
  const failed = []

  console.log(
    `[catalogue:add] Category "${TARGET_CATEGORY}" : ${
      categoryCreated ? (isDryRun ? 'would create' : 'created') : 'found existing'
    }`
  )

  for (const name of REAL_PRODUCTS) {
    const lowerName = name.toLowerCase()
    if (existingNamesLower.has(lowerName)) {
      skipped.push(name)
      continue
    }

    if (isDryRun) {
      created.push(`${name} (dry-run)`)
      continue
    }

    const { response, parsed } = await apiFetch(baseUrl, '/api/pieces', {
      method: 'POST',
      cookie,
      body: {
        name,
        category_id: category.id,
        category: TARGET_CATEGORY,
        listing_type: 'both',
        sale_price: null,
        rent_price: null,
        default_deposit: 0,
        size: 'Free size',
        color: null,
        photos: [],
        is_published: false,
        public_description: '',
        status: 'available',
      },
    })

    if (response.ok) {
      created.push(name)
      existingNamesLower.add(lowerName)
    } else {
      failed.push({
        name,
        status: response.status,
        error: parsed?.error || 'Request failed',
      })
    }
  }

  console.log('\n[catalogue:add] Summary:')
  console.log(`  - created (${created.length}): ${created.join(', ') || 'none'}`)
  console.log(`  - skipped (${skipped.length}): ${skipped.join(', ') || 'none'}`)
  console.log(
    `  - failed  (${failed.length}): ${
      failed.map((f) => `${f.name} [${f.status}: ${f.error}]`).join('; ') || 'none'
    }`
  )

  if (failed.length > 0) {
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('[catalogue:add] Failed:', err.message || err)
  process.exit(1)
})
