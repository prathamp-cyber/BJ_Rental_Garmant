import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import dotenv from 'dotenv'
import ws from 'ws'
import { Pool, neonConfig } from '@neondatabase/serverless'
import { maskDatabaseHost } from './utils/scriptSafety.js'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

neonConfig.webSocketConstructor = ws

const CATALOGUE_PATH = path.resolve(process.cwd(), 'config', 'catalogue.json')
const DEMO_MANIFEST_PATH = path.resolve(process.cwd(), 'scripts', 'demo-site-manifest.json')
const CATALOGUE = JSON.parse(fs.readFileSync(CATALOGUE_PATH, 'utf8'))

const DEMO_SLIDE_HEADLINES_LOWER = [
  'wedding season arrivals',
  'royal wedding sherwanis',
  'reception indo-western',
]

function hasFlag(flag) {
  return process.argv.slice(2).includes(flag)
}

function buildPool(rawDatabaseUrl) {
  const cleaned = String(rawDatabaseUrl || '').trim().replace(/^["']|["']$/g, '')
  if (!cleaned) {
    throw new Error('DATABASE_URL environment variable is required.')
  }
  return new Pool({
    connectionString: cleaned,
    max: 3,
    connectionTimeoutMillis: 10000,
  })
}

async function collectTableCounts(client) {
  const res = await client.query(`
    SELECT
      (SELECT count(*)::int FROM categories) AS categories,
      (SELECT count(*)::int FROM pieces) AS pieces,
      (SELECT count(*)::int FROM piece_photos) AS piece_photos,
      (SELECT count(*)::int FROM bookings) AS bookings,
      (SELECT count(*)::int FROM booking_items) AS booking_items,
      (SELECT count(*)::int FROM payments) AS payments,
      (SELECT count(*)::int FROM invoices) AS invoices,
      (SELECT count(*)::int FROM enquiries) AS enquiries,
      (SELECT count(*)::int FROM customers) AS customers,
      (SELECT count(*)::int FROM hero_slides) AS hero_slides,
      (SELECT count(*)::int FROM audit_log) AS audit_log
  `)
  return res.rows[0]
}

async function analyzePurgePlan(client, { includeCustomers }) {
  const realNamesLower = CATALOGUE.map((c) => c.name.trim().toLowerCase())
  const realCatNamesLower = CATALOGUE.map((c) => c.category.trim().toLowerCase())

  const before = await collectTableCounts(client)

  const piecesRes = await client.query(
    `SELECT id, name, category_id, lower(btrim(name)) = ANY($1::text[]) AS is_real
     FROM pieces
     ORDER BY created_at ASC`,
    [realNamesLower]
  )
  const keptPieces = piecesRes.rows.filter((r) => r.is_real)
  const deletedPieces = piecesRes.rows.filter((r) => !r.is_real)
  const keptPieceIds = keptPieces.map((r) => r.id)
  const deletedPieceIds = deletedPieces.map((r) => r.id)

  const deletedBookingsRes = await client.query(
    `SELECT DISTINCT b.id
     FROM bookings b
     WHERE EXISTS (
       SELECT 1 FROM booking_items bi
       WHERE bi.booking_id = b.id AND bi.piece_id = ANY($1::uuid[])
     )
     OR NOT EXISTS (
       SELECT 1 FROM booking_items bi
       WHERE bi.booking_id = b.id AND NOT (bi.piece_id = ANY($1::uuid[]))
     )`,
    [deletedPieceIds]
  )
  const deletedBookingIds = deletedBookingsRes.rows.map((r) => r.id)

  const [
    invoicesRes,
    paymentsRes,
    bookingItemsRes,
    piecePhotosRes,
    categoriesRes,
    enquiriesRes,
    customersZeroBookingsRes,
    heroSlidesRes,
  ] = await Promise.all([
    client.query(`SELECT count(*)::int AS c FROM invoices WHERE booking_id = ANY($1::uuid[])`, [deletedBookingIds]),
    client.query(`SELECT count(*)::int AS c FROM payments WHERE booking_id = ANY($1::uuid[])`, [deletedBookingIds]),
    client.query(
      `SELECT count(*)::int AS c FROM booking_items WHERE booking_id = ANY($1::uuid[]) OR piece_id = ANY($2::uuid[])`,
      [deletedBookingIds, deletedPieceIds]
    ),
    client.query(`SELECT count(*)::int AS c FROM piece_photos WHERE piece_id = ANY($1::uuid[])`, [deletedPieceIds]),
    client.query(`SELECT id, name, slug FROM categories ORDER BY sort_order ASC, name ASC`),
    client.query(
      `SELECT
         count(*)::int AS total,
         count(*) FILTER (WHERE piece_id = ANY($1::uuid[]))::int AS nulled_links
       FROM enquiries`,
      [deletedPieceIds]
    ),
    client.query(
      `SELECT count(*)::int AS c
       FROM customers c
       WHERE NOT EXISTS (
         SELECT 1 FROM bookings b
         WHERE b.customer_id = c.id
           AND NOT (b.id = ANY($1::uuid[]))
       )`,
      [deletedBookingIds]
    ),
    client.query(`SELECT id, headline, link_type, link_value FROM hero_slides ORDER BY sort_order ASC, created_at ASC`),
  ])

  const existingRealCatNamesLower = new Set(
    categoriesRes.rows
      .filter((c) => realCatNamesLower.includes(c.name.trim().toLowerCase()))
      .map((c) => c.name.trim().toLowerCase())
  )
  const missingRealCategories = CATALOGUE.filter((c) => !existingRealCatNamesLower.has(c.category.toLowerCase()))
  const deletedCategories = categoriesRes.rows.filter(
    (c) => !realCatNamesLower.includes(c.name.trim().toLowerCase())
  )

  const survivingPieceSet = new Set(keptPieceIds)
  const survivingPieceSlugRes = keptPieceIds.length
    ? await client.query(`SELECT slug FROM pieces WHERE id = ANY($1::uuid[])`, [keptPieceIds])
    : { rows: [] }
  for (const r of survivingPieceSlugRes.rows) {
    if (r.slug) survivingPieceSet.add(r.slug)
  }

  const survivingCategorySet = new Set(CATALOGUE.map((c) => c.slug.toLowerCase()))
  for (const cat of categoriesRes.rows) {
    if (realCatNamesLower.includes(cat.name.trim().toLowerCase())) {
      survivingCategorySet.add(cat.id)
      if (cat.slug) survivingCategorySet.add(cat.slug.toLowerCase())
    }
  }

  const deletedHeroSlides = []
  const remainingHeroSlides = []
  for (const slide of heroSlidesRes.rows) {
    const headlineLower = String(slide.headline || '').trim().toLowerCase()
    const isKnownDemoHeadline =
      DEMO_SLIDE_HEADLINES_LOWER.some((h) => headlineLower === h || headlineLower.startsWith(h))
    const linkVal = String(slide.link_value || '').trim()
    let hasBrokenLink = false
    if (slide.link_type === 'piece') {
      hasBrokenLink = !linkVal || !survivingPieceSet.has(linkVal)
    } else if (slide.link_type === 'category') {
      hasBrokenLink = !linkVal || !survivingCategorySet.has(linkVal.toLowerCase())
    }

    if (isKnownDemoHeadline || hasBrokenLink) {
      deletedHeroSlides.push({
        ...slide,
        reason: isKnownDemoHeadline ? 'known demo headline' : `broken ${slide.link_type} link`,
      })
    } else {
      remainingHeroSlides.push(slide)
    }
  }

  return {
    before,
    keptPieces,
    deletedPieceIds,
    deletedBookingIds,
    counts: {
      invoicesToDelete: invoicesRes.rows[0].c,
      paymentsToDelete: paymentsRes.rows[0].c,
      bookingItemsToDelete: bookingItemsRes.rows[0].c,
      bookingsToDelete: deletedBookingIds.length,
      piecePhotosToDelete: piecePhotosRes.rows[0].c,
      piecesToDelete: deletedPieceIds.length,
      piecesToKeep: keptPieces.length,
      categoriesToDelete: deletedCategories.length,
      categoriesToEnsure: missingRealCategories.length,
      enquiriesKept: enquiriesRes.rows[0].total,
      enquiriesPieceIdNulled: enquiriesRes.rows[0].nulled_links,
      customersZeroBookingsAfterPurge: customersZeroBookingsRes.rows[0].c,
      customersToDelete: includeCustomers ? customersZeroBookingsRes.rows[0].c : 0,
      heroSlidesToDelete: deletedHeroSlides.length,
    },
    deletedHeroSlides,
    remainingHeroSlides,
  }
}

async function confirmDoubleStep() {
  const rl = readline.createInterface({ input: process.stdin })
  const lineIter = rl[Symbol.asyncIterator]()
  try {
    process.stdout.write(
      'Step 1/2 — Confirm a Neon backup branch exists by typing YES-BACKUP: '
    )
    const first = (await lineIter.next()).value ?? ''
    if (first.trim() !== 'YES-BACKUP') {
      console.error('Aborted: confirmation did not match YES-BACKUP.')
      process.exit(1)
    }

    process.stdout.write(
      'Step 2/2 — Permanently purge non-real data by typing DELETE MOCK DATA: '
    )
    const second = (await lineIter.next()).value ?? ''
    if (second.trim() !== 'DELETE MOCK DATA') {
      console.error('Aborted: confirmation did not match DELETE MOCK DATA.')
      process.exit(1)
    }
  } finally {
    rl.close()
  }
}

async function executePurge(client, plan, { includeCustomers }) {
  const realCatMap = new Map()

  for (const entry of CATALOGUE) {
    const existingRes = await client.query(
      `SELECT id FROM categories WHERE lower(btrim(name)) = lower(btrim($1)) LIMIT 1`,
      [entry.category]
    )
    if (existingRes.rows.length > 0) {
      const catId = existingRes.rows[0].id
      await client.query(
        `UPDATE categories SET name = $2, slug = $3, sort_order = $4 WHERE id = $1`,
        [catId, entry.category, entry.slug, entry.sort_order]
      )
      realCatMap.set(entry.category.toLowerCase(), catId)
    } else {
      const slugConflict = await client.query(
        `SELECT id, name FROM categories WHERE slug = $1 LIMIT 1`,
        [entry.slug]
      )
      if (slugConflict.rows.length > 0) {
        await client.query(
          `UPDATE categories SET slug = $2 WHERE id = $1`,
          [slugConflict.rows[0].id, `legacy-${entry.slug}-${slugConflict.rows[0].id.slice(0, 6)}`]
        )
      }
      const inserted = await client.query(
        `INSERT INTO categories (name, slug, sort_order) VALUES ($1, $2, $3) RETURNING id`,
        [entry.category, entry.slug, entry.sort_order]
      )
      realCatMap.set(entry.category.toLowerCase(), inserted.rows[0].id)
    }
  }

  for (const entry of CATALOGUE) {
    const targetCategoryId = realCatMap.get(entry.category.toLowerCase())
    await client.query(
      `UPDATE pieces
       SET category_id = $1
       WHERE lower(btrim(name)) = lower(btrim($2))
         AND category_id IS DISTINCT FROM $1`,
      [targetCategoryId, entry.name]
    )
  }

  const deletedBookingIds = plan.deletedBookingIds
  const deletedPieceIds = plan.deletedPieceIds

  if (deletedBookingIds.length > 0) {
    await client.query(`DELETE FROM invoices WHERE booking_id = ANY($1::uuid[])`, [deletedBookingIds])
    await client.query(`DELETE FROM payments WHERE booking_id = ANY($1::uuid[])`, [deletedBookingIds])
  }

  if (deletedBookingIds.length > 0 || deletedPieceIds.length > 0) {
    await client.query(
      `DELETE FROM booking_items WHERE booking_id = ANY($1::uuid[]) OR piece_id = ANY($2::uuid[])`,
      [deletedBookingIds, deletedPieceIds]
    )
  }

  if (deletedBookingIds.length > 0) {
    await client.query(`DELETE FROM bookings WHERE id = ANY($1::uuid[])`, [deletedBookingIds])
  }

  if (deletedPieceIds.length > 0) {
    await client.query(`UPDATE enquiries SET piece_id = NULL WHERE piece_id = ANY($1::uuid[])`, [deletedPieceIds])
    await client.query(`DELETE FROM piece_photos WHERE piece_id = ANY($1::uuid[])`, [deletedPieceIds])
    await client.query(`DELETE FROM pieces WHERE id = ANY($1::uuid[])`, [deletedPieceIds])
  }

  const realCatNamesLower = CATALOGUE.map((c) => c.category.trim().toLowerCase())
  await client.query(
    `DELETE FROM categories c
     WHERE NOT (lower(btrim(c.name)) = ANY($1::text[]))
       AND NOT EXISTS (SELECT 1 FROM pieces p WHERE p.category_id = c.id)`,
    [realCatNamesLower]
  )

  if (includeCustomers) {
    await client.query(
      `DELETE FROM customers c
       WHERE NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = c.id)`
    )
  }

  const heroIdsToDelete = plan.deletedHeroSlides.map((s) => s.id)
  if (heroIdsToDelete.length > 0) {
    await client.query(`DELETE FROM hero_slides WHERE id = ANY($1::uuid[])`, [heroIdsToDelete])
  }
}

function printSummaryTable(label, counts) {
  console.log(`\n${label}:`)
  for (const [k, v] of Object.entries(counts)) {
    console.log(`  - ${k.padEnd(15)} : ${v}`)
  }
}

async function main() {
  const execute = hasFlag('--execute')
  const includeCustomers = hasFlag('--include-customers')

  if (process.env.NODE_ENV === 'production' && !execute) {
    console.error(
      '[catalogue:purge-mock] Refused: NODE_ENV is "production" and --execute was not supplied.'
    )
    process.exit(1)
  }

  const maskedHost = maskDatabaseHost(process.env.DATABASE_URL)
  console.log(`[catalogue:purge-mock] Mode                  : ${execute ? 'EXECUTE (writes inside 1 transaction)' : 'DRY RUN (read-only)'}`)
  console.log(`[catalogue:purge-mock] Masked DB Host        : ${maskedHost}`)
  console.log(`[catalogue:purge-mock] Include customers?    : ${includeCustomers ? 'YES (delete 0-booking customers)' : 'NO (keep all customers)'}`)

  if (fs.existsSync(DEMO_MANIFEST_PATH)) {
    console.log(
      '\nNotice: scripts/demo-site-manifest.json is present — demo ImageKit uploads may still exist in ImageKit.\n' +
        'Run "npm run demo:site:remove" first if you want to remove those ImageKit files (this purge script never deletes ImageKit files).'
    )
  }

  const pool = buildPool(process.env.DATABASE_URL)
  try {
    let previewPlan
    const readClient = await pool.connect()
    try {
      previewPlan = await analyzePurgePlan(readClient, { includeCustomers })
    } finally {
      readClient.release()
    }

    printSummaryTable('Before row counts', previewPlan.before)

    console.log('\nPlanned purge summary:')
    console.log(`  - real pieces to keep              : ${previewPlan.counts.piecesToKeep}`)
    console.log(`  - non-real pieces to delete        : ${previewPlan.counts.piecesToDelete}`)
    console.log(`  - piece_photos to delete           : ${previewPlan.counts.piecePhotosToDelete}`)
    console.log(`  - real categories to ensure        : ${previewPlan.counts.categoriesToEnsure} new (7 total normalised)`)
    console.log(`  - non-real categories to delete    : ${previewPlan.counts.categoriesToDelete}`)
    console.log(`  - bookings to delete               : ${previewPlan.counts.bookingsToDelete}`)
    console.log(`  - booking_items to delete          : ${previewPlan.counts.bookingItemsToDelete}`)
    console.log(`  - payments to delete               : ${previewPlan.counts.paymentsToDelete}`)
    console.log(`  - invoices to delete               : ${previewPlan.counts.invoicesToDelete}`)
    console.log(`  - enquiries kept / piece_id nulled : ${previewPlan.counts.enquiriesKept} kept / ${previewPlan.counts.enquiriesPieceIdNulled} unlinked`)
    console.log(`  - customers with 0 bookings after  : ${previewPlan.counts.customersZeroBookingsAfterPurge} (${includeCustomers ? `will delete ${previewPlan.counts.customersToDelete}` : 'all kept'})`)
    console.log(`  - hero_slides to delete            : ${previewPlan.counts.heroSlidesToDelete}`)
    console.log(`  - audit_log                        : untouched (${previewPlan.before.audit_log} rows)`)

    if (previewPlan.deletedHeroSlides.length > 0) {
      console.log('\nHero slides marked for removal:')
      for (const s of previewPlan.deletedHeroSlides) {
        console.log(`  - ${s.id} | "${s.headline}" (${s.reason})`)
      }
    }
    if (previewPlan.remainingHeroSlides.length > 0) {
      console.log('\nRemaining hero slides (untouched):')
      for (const s of previewPlan.remainingHeroSlides) {
        console.log(`  - ${s.id} | "${s.headline}" [${s.link_type}:${s.link_value || ''}]`)
      }
    } else {
      console.log('\nRemaining hero slides (untouched): none')
    }

    if (!execute) {
      console.log('\n[catalogue:purge-mock] Dry run complete. No database changes were written.')
      return
    }

    await confirmDoubleStep()

    const txClient = await pool.connect()
    try {
      await txClient.query('BEGIN')
      try {
        const txPlan = await analyzePurgePlan(txClient, { includeCustomers })
        await executePurge(txClient, txPlan, { includeCustomers })
        const after = await collectTableCounts(txClient)
        await txClient.query('COMMIT')
        printSummaryTable('After purge row counts', after)
        console.log('\n[catalogue:purge-mock] Purge committed successfully in a single transaction.')
      } catch (err) {
        await txClient.query('ROLLBACK').catch(() => {})
        throw err
      }
    } finally {
      txClient.release()
    }
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error('[catalogue:purge-mock] Failed:', err.message || err)
  process.exit(1)
})
