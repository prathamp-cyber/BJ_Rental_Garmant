import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import ImageKit from '@imagekit/nodejs'
import {
  assertNoCliPassword,
  confirmWriteOrExit,
  printTargetBanner,
} from './utils/scriptSafety.js'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

const MANIFEST_PATH = path.resolve(process.cwd(), 'scripts/demo-site-manifest.json')
const isRemove = process.argv.includes('--remove')
const isForce = process.argv.includes('--force')
const isDryRun = process.argv.includes('--dry-run')

assertNoCliPassword()

function extractAuthCookie(headers) {
  const setCookies =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie')]
        : []

  for (const raw of setCookies) {
    const pair = raw.split(';')[0]?.trim()
    if (pair && pair.startsWith('auth_token=')) {
      return pair
    }
  }
  return null
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options)
  const payload = await res.json().catch(() => null)
  return { res, payload }
}

function loadManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return { touchedPieces: [], heroSlideIds: [], uploadedFiles: [] }
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    return {
      touchedPieces: Array.isArray(parsed.touchedPieces) ? parsed.touchedPieces : [],
      heroSlideIds: Array.isArray(parsed.heroSlideIds) ? parsed.heroSlideIds : [],
      uploadedFiles: Array.isArray(parsed.uploadedFiles) ? parsed.uploadedFiles : [],
    }
  } catch {
    return { touchedPieces: [], heroSlideIds: [], uploadedFiles: [] }
  }
}

function saveManifest(manifest) {
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}

async function loginToAdminApi(baseUrl) {
  const ownerEmail = (process.env.OWNER_EMAIL || '').trim()
  const ownerPassword = process.env.OWNER_PASSWORD_PLAIN

  if (!ownerPassword) {
    console.error(
      'Error: OWNER_PASSWORD_PLAIN environment variable is missing.\n' +
        'Set it in your terminal before running this script:\n' +
        '  PowerShell: $env:OWNER_PASSWORD_PLAIN="my-password"\n' +
        '  Bash:       export OWNER_PASSWORD_PLAIN="my-password"'
    )
    process.exit(1)
  }

  if (!ownerEmail) {
    console.error('Error: OWNER_EMAIL environment variable is missing (check .env.local or .env).')
    process.exit(1)
  }

  const { res, payload } = await fetchJson(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
  })

  if (!res.ok) {
    console.error(`Login failed (${res.status}): ${payload?.error || 'Unknown error'}`)
    process.exit(1)
  }

  const cookie = extractAuthCookie(res.headers)
  if (!cookie) {
    console.error('Login succeeded but no auth_token cookie was returned by the server.')
    process.exit(1)
  }
  return cookie
}

async function runRemove(baseUrl, authCookie) {
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.log('No scripts/demo-site-manifest.json found; nothing to remove.')
    return
  }

  const manifest = loadManifest()
  const failures = []
  let piecesCleaned = 0
  let slidesDeleted = 0
  let filesDeleted = 0

  const remainingPieces = []
  for (const pieceId of manifest.touchedPieces) {
    try {
      const { res: unpubRes, payload: unpubPayload } = await fetchJson(
        `${baseUrl}/api/pieces/${encodeURIComponent(pieceId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: authCookie },
          body: JSON.stringify({ is_published: false, is_featured: false, is_sold_out: false }),
        }
      )
      if (unpubRes.status !== 404 && !unpubRes.ok) {
        throw new Error(unpubPayload?.error || `Unpublish failed (${unpubRes.status})`)
      }

      const { res: clearRes, payload: clearPayload } = await fetchJson(
        `${baseUrl}/api/pieces/${encodeURIComponent(pieceId)}/photos`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: authCookie },
          body: JSON.stringify({ photos: [] }),
        }
      )
      if (clearRes.status !== 404 && !clearRes.ok) {
        throw new Error(clearPayload?.error || `Clear photos failed (${clearRes.status})`)
      }
      piecesCleaned += 1
    } catch (err) {
      remainingPieces.push(pieceId)
      failures.push(`Piece ${pieceId}: ${err.message}`)
    }
  }

  const remainingSlides = []
  for (const slideId of manifest.heroSlideIds) {
    try {
      const { res: delRes, payload: delPayload } = await fetchJson(
        `${baseUrl}/api/hero-slides/${encodeURIComponent(slideId)}`,
        {
          method: 'DELETE',
          headers: { Cookie: authCookie },
        }
      )
      if (delRes.status !== 404 && !delRes.ok) {
        throw new Error(delPayload?.error || `Delete slide failed (${delRes.status})`)
      }
      slidesDeleted += 1
    } catch (err) {
      remainingSlides.push(slideId)
      failures.push(`Hero slide ${slideId}: ${err.message}`)
    }
  }

  const remainingFiles = []
  if (manifest.uploadedFiles.length > 0) {
    const privateKey = (process.env.IMAGEKIT_PRIVATE_KEY || '').trim()
    if (!privateKey) {
      failures.push('IMAGEKIT_PRIVATE_KEY is missing in .env.local; cannot delete uploaded files from ImageKit.')
      remainingFiles.push(...manifest.uploadedFiles)
    } else {
      const ik = new ImageKit({ privateKey })
      for (const entry of manifest.uploadedFiles) {
        if (!entry?.fileId) continue
        try {
          await ik.files.delete(entry.fileId)
          filesDeleted += 1
        } catch (err) {
          const msg = err?.message || String(err)
          if (err?.status === 404 || /not found/i.test(msg)) {
            filesDeleted += 1
          } else {
            remainingFiles.push(entry)
            failures.push(`ImageKit file ${entry.fileId}: ${msg}`)
          }
        }
      }
    }
  }

  if (failures.length === 0) {
    fs.unlinkSync(MANIFEST_PATH)
  } else {
    saveManifest({
      touchedPieces: remainingPieces,
      heroSlideIds: remainingSlides,
      uploadedFiles: remainingFiles,
    })
  }

  console.log('\n=== demo:site:remove SUMMARY ===')
  console.log(`Pieces unpublished & cleared: ${piecesCleaned}`)
  console.log(`Hero slides deleted: ${slidesDeleted}`)
  console.log(`ImageKit files deleted: ${filesDeleted}`)
  console.log(`Failures: ${failures.length}`)
  for (const f of failures) {
    console.error(`  - ${f}`)
  }
  if (failures.length > 0) {
    process.exit(1)
  }
}

async function runDryRun(baseUrl) {
  printTargetBanner({ scriptName: 'demo:site:remove', baseUrl })
  const manifest = loadManifest()
  console.log(
    `[DRY RUN] Would unpublish/clear ${manifest.touchedPieces.length} piece(s), delete ${manifest.heroSlideIds.length} hero slide(s), and delete ${manifest.uploadedFiles.length} ImageKit file(s). No changes written.`
  )
}

async function main() {
  if (!isRemove) {
    console.error(
      'Demo data seeding has been retired. Only cleanup via "--remove" (npm run demo:site:remove) is supported.\n' +
        'To install the real product catalogue, run "npm run catalogue:install -- --execute".'
    )
    process.exit(1)
  }

  const baseUrl = (process.env.API_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '')
  if (isDryRun) {
    await runDryRun(baseUrl)
    return
  }

  await confirmWriteOrExit({
    scriptName: 'demo:site:remove',
    baseUrl,
    force: isForce,
  })

  const authCookie = await loginToAdminApi(baseUrl)
  await runRemove(baseUrl, authCookie)
}

main().catch((err) => {
  console.error('Unexpected error:', err.message || err)
  process.exit(1)
})
