import path from 'node:path'
import readline from 'node:readline/promises'
import dotenv from 'dotenv'
import ws from 'ws'
import { Pool, neonConfig } from '@neondatabase/serverless'
import { maskDatabaseHost } from './utils/scriptSafety.js'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

neonConfig.webSocketConstructor = ws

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

async function collectCounts(client) {
  const res = await client.query(`
    SELECT
      (SELECT count(*)::int FROM categories) AS categories,
      (SELECT count(*)::int FROM categories WHERE name ILIKE '%lehenga%') AS lehenga_categories,
      (SELECT count(*)::int FROM pieces) AS total_pieces,
      (SELECT count(*)::int FROM pieces WHERE archived_at IS NULL) AS active_pieces,
      (
        SELECT count(*)::int
        FROM pieces p
        JOIN categories c ON c.id = p.category_id
        WHERE p.archived_at IS NULL
          AND (p.name ILIKE '%lehenga%' OR c.name ILIKE '%lehenga%')
      ) AS active_lehenga_pieces,
      (SELECT count(*)::int FROM piece_photos) AS piece_photos,
      (SELECT count(*)::int FROM enquiries) AS enquiries
  `)
  return res.rows[0]
}

async function analyzePlan(client) {
  const before = await collectCounts(client)

  const targetRes = await client.query(`
    SELECT
      p.id,
      p.name,
      p.slug,
      p.category_id,
      c.name AS category_name,
      (SELECT count(*)::int FROM booking_items bi WHERE bi.piece_id = p.id) AS booking_count,
      (
        SELECT count(*)::int
        FROM booking_items bi
        JOIN invoices i ON i.booking_id = bi.booking_id
        WHERE bi.piece_id = p.id
      ) AS invoice_count,
      (SELECT count(*)::int FROM piece_photos pp WHERE pp.piece_id = p.id) AS photo_count,
      (SELECT count(*)::int FROM enquiries e WHERE e.piece_id = p.id) AS enquiry_count
    FROM pieces p
    JOIN categories c ON c.id = p.category_id
    WHERE p.archived_at IS NULL
      AND (p.name ILIKE '%lehenga%' OR c.name ILIKE '%lehenga%')
    ORDER BY p.created_at ASC
  `)

  const toDelete = []
  const toArchive = []
  for (const row of targetRes.rows) {
    if (row.booking_count === 0 && row.invoice_count === 0) {
      toDelete.push(row)
    } else {
      toArchive.push(row)
    }
  }

  const deletedIds = toDelete.map((r) => r.id)
  const lehengaCatsRes = await client.query(
    `SELECT c.id, c.name, c.slug
     FROM categories c
     WHERE c.name ILIKE '%lehenga%'
       AND NOT EXISTS (
         SELECT 1 FROM pieces p
         WHERE p.category_id = c.id
           AND NOT (p.id = ANY($1::uuid[]))
       )
     ORDER BY c.name ASC`,
    [deletedIds]
  )

  return {
    before,
    toDelete,
    toArchive,
    categoriesToDelete: lehengaCatsRes.rows,
  }
}

async function confirmDoubleStep() {
  const rl = readline.createInterface({ input: process.stdin })
  const lineIter = rl[Symbol.asyncIterator]()
  try {
    process.stdout.write(
      '\nStep 1/2 — Confirm you have a database backup by typing YES-BACKUP: '
    )
    const first = (await lineIter.next()).value ?? ''
    if (first.trim() !== 'YES-BACKUP') {
      console.error('Aborted: confirmation did not match YES-BACKUP.')
      process.exit(1)
    }

    process.stdout.write(
      'Step 2/2 — Permanently remove lehenga piece(s)/category by typing REMOVE LEHENGA: '
    )
    const second = (await lineIter.next()).value ?? ''
    if (second.trim() !== 'REMOVE LEHENGA') {
      console.error('Aborted: confirmation did not match REMOVE LEHENGA.')
      process.exit(1)
    }
  } finally {
    rl.close()
  }
}

async function executePlan(client, plan) {
  const deletedIds = plan.toDelete.map((r) => r.id)

  if (deletedIds.length > 0) {
    await client.query(
      `UPDATE enquiries SET piece_id = NULL WHERE piece_id = ANY($1::uuid[])`,
      [deletedIds]
    )
    await client.query(
      `DELETE FROM piece_photos WHERE piece_id = ANY($1::uuid[])`,
      [deletedIds]
    )
    await client.query(
      `DELETE FROM pieces WHERE id = ANY($1::uuid[])`,
      [deletedIds]
    )
  }

  for (const row of plan.toArchive) {
    await client.query(
      `UPDATE pieces
       SET archived_at = COALESCE(archived_at, now()),
           is_published = false
       WHERE id = $1`,
      [row.id]
    )
  }

  await client.query(`
    DELETE FROM categories c
    WHERE c.name ILIKE '%lehenga%'
      AND NOT EXISTS (SELECT 1 FROM pieces p WHERE p.category_id = c.id)
  `)
}

function printCounts(label, counts) {
  console.log(`\n${label}:`)
  for (const [k, v] of Object.entries(counts)) {
    console.log(`  - ${k.padEnd(22)}: ${v}`)
  }
}

function printPlanSummary(plan) {
  console.log('\nPlanned changes:')
  console.log(`  - pieces to delete         : ${plan.toDelete.length}`)
  for (const r of plan.toDelete) {
    console.log(
      `      * DELETE "${r.name}" [category: "${r.category_name}", photos: ${r.photo_count}, enquiries nulled: ${r.enquiry_count}]`
    )
  }
  console.log(`  - pieces to archive        : ${plan.toArchive.length}`)
  for (const r of plan.toArchive) {
    console.log(
      `      * ARCHIVE "${r.name}" [category: "${r.category_name}"] — skipped delete because ${r.booking_count} booking(s), ${r.invoice_count} invoice(s)`
    )
  }
  console.log(`  - lehenga categories to del: ${plan.categoriesToDelete.length}`)
  for (const c of plan.categoriesToDelete) {
    console.log(`      * DELETE category "${c.name}" (${c.slug})`)
  }
}

async function main() {
  const execute = hasFlag('--execute')
  const maskedHost = maskDatabaseHost(process.env.DATABASE_URL)

  console.log(
    `[catalogue:remove-lehenga] Mode           : ${
      execute ? 'EXECUTE (single transaction)' : 'DRY RUN (read-only)'
    }`
  )
  console.log(`[catalogue:remove-lehenga] Masked DB Host : ${maskedHost}`)

  const pool = buildPool(process.env.DATABASE_URL)
  try {
    let previewPlan
    const readClient = await pool.connect()
    try {
      previewPlan = await analyzePlan(readClient)
    } finally {
      readClient.release()
    }

    printCounts('Before counts', previewPlan.before)
    printPlanSummary(previewPlan)

    const hasChanges =
      previewPlan.toDelete.length > 0 ||
      previewPlan.toArchive.length > 0 ||
      previewPlan.categoriesToDelete.length > 0

    if (!hasChanges) {
      console.log('\n[catalogue:remove-lehenga] Nothing to change.')
      return
    }

    if (!execute) {
      console.log('\n[catalogue:remove-lehenga] Dry run complete. No database changes were written.')
      return
    }

    await confirmDoubleStep()

    const txClient = await pool.connect()
    try {
      await txClient.query('BEGIN')
      try {
        const txPlan = await analyzePlan(txClient)
        await executePlan(txClient, txPlan)
        const after = await collectCounts(txClient)
        await txClient.query('COMMIT')

        printCounts('After counts', after)
        console.log('\n[catalogue:remove-lehenga] Completed and committed in one transaction.')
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
  console.error('[catalogue:remove-lehenga] Failed:', err.message || err)
  process.exit(1)
})
