import fs from 'node:fs'
import path from 'node:path'
import ws from 'ws'
import { Client, neonConfig } from '@neondatabase/serverless'
import '../server/env.js'

neonConfig.webSocketConstructor = ws

const connectionString = (process.env.DATABASE_URL_UNPOOLED || '').trim()
if (!connectionString) {
  console.error('Error: DATABASE_URL_UNPOOLED must be set to run migrations.')
  process.exit(1)
}

const migrationsDir = path.resolve(process.cwd(), 'db', 'migrations')
const imagekitEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT || '').trim()

const client = new Client({ connectionString })
await client.connect()

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)

  // Detect an existing v1 database and record baseline 001 without re-applying it
  const v1Check = await client.query(`
    SELECT
      EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pieces') AS has_pieces,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pieces' AND column_name = 'operational_status') AS has_v2_col
  `)

  if (v1Check.rows[0].has_pieces && !v1Check.rows[0].has_v2_col) {
    await client.query(
      `INSERT INTO schema_migrations (version) VALUES ('001_baseline') ON CONFLICT (version) DO NOTHING`
    )
    console.log('Recorded baseline migration: 001_baseline')

    const beforeRes = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM pieces) AS pieces,
        (SELECT COUNT(*)::int FROM bookings) AS bookings,
        (SELECT COUNT(*)::int FROM invoices) AS invoices
    `)
    console.log('Before migration counts:', beforeRes.rows[0])
  }

  const appliedRes = await client.query(`SELECT version FROM schema_migrations`)
  const appliedVersions = new Set(appliedRes.rows.map((r) => r.version))

  const files = fs.existsSync(migrationsDir)
    ? fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort()
    : []

  for (const file of files) {
    const version = file.replace(/\.sql$/, '')
    if (appliedVersions.has(version)) {
      console.log(`Skipping already applied migration: ${version}`)
      continue
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
    console.log(`Applying migration: ${version}...`)

    await client.query('BEGIN')
    try {
      await client.query(`SET LOCAL lock_timeout = '5s'`)
      await client.query(`SET LOCAL statement_timeout = '120s'`)
      await client.query(`SELECT set_config('app.imagekit_url_endpoint', $1, true)`, [
        imagekitEndpoint,
      ])

      const beforePiecesRes =
        version === '003_public_catalogue'
          ? await client.query(`SELECT COUNT(*)::int AS pieces FROM pieces`)
          : null

      await client.query(sql)
      await client.query(`INSERT INTO schema_migrations (version) VALUES ($1)`, [version])

      // Collect post-migration verification report inside the same transaction
      if (version === '002_schema_v2') {
        const hasLegacyRes = await client.query(`
          SELECT EXISTS (
            SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'legacy_bookings'
          ) AS has_legacy
        `)

        if (hasLegacyRes.rows[0].has_legacy) {
          const afterCounts = await client.query(`
            SELECT
              (SELECT COUNT(*)::int FROM legacy_pieces) AS legacy_pieces,
              (SELECT COUNT(*)::int FROM pieces) AS v2_pieces,
              (SELECT COUNT(*)::int FROM legacy_bookings) AS legacy_bookings,
              (SELECT COUNT(*)::int FROM bookings) AS v2_bookings,
              (SELECT COUNT(*)::int FROM booking_items) AS v2_booking_items,
              (SELECT COUNT(*)::int FROM legacy_invoices) AS legacy_invoices,
              (SELECT COUNT(*)::int FROM invoices) AS v2_invoices,
              (SELECT COUNT(*)::int FROM categories) AS categories,
              (SELECT COUNT(*)::int FROM customers) AS customers
          `)

          const mappingCheck = await client.query(`
            SELECT
              (SELECT COUNT(*)::int FROM legacy_bookings lb WHERE NOT EXISTS (SELECT 1 FROM bookings b WHERE b.id = lb.id)) AS missing_bookings,
              (SELECT COUNT(*)::int FROM legacy_invoices li WHERE NOT EXISTS (SELECT 1 FROM invoices i WHERE i.id = li.id)) AS missing_invoices
          `)

          const photoReport = await client.query(`
            SELECT
              COUNT(*) FILTER (WHERE photo_key IS NOT NULL)::int AS converted_to_photo_key,
              COUNT(*) FILTER (WHERE legacy_photo_url IS NOT NULL)::int AS kept_in_legacy_photo_url,
              COUNT(*) FILTER (WHERE photo_key IS NULL AND legacy_photo_url IS NULL)::int AS no_photo
            FROM pieces
          `)

          const invalidPhones = await client.query(`
            SELECT id, full_name, phone
            FROM customers
            WHERE phone LIKE 'INVALID-%'
            ORDER BY created_at ASC
          `)

          console.log('After migration counts:', afterCounts.rows[0])
          console.log('1:1 ID mapping check:', mappingCheck.rows[0])
          console.log('Photo URL conversion report:', photoReport.rows[0])
          console.log(
            `Customer de-duplication report: ${afterCounts.rows[0].legacy_bookings} legacy booking(s) -> ${afterCounts.rows[0].customers} unique customer(s), ${invalidPhones.rows.length} placeholder phone(s)`
          )
          if (invalidPhones.rows.length > 0) {
            console.log('Placeholder phone customers:', invalidPhones.rows)
          }
        }
      }

      if (version === '003_public_catalogue') {
        const pubSummary = await client.query(`
          SELECT
            (SELECT COUNT(*)::int FROM pieces) AS pieces_after,
            (SELECT COUNT(DISTINCT slug)::int FROM pieces) AS distinct_piece_slugs,
            (SELECT COUNT(*) FILTER (WHERE is_published = true)::int FROM pieces) AS published_pieces,
            (SELECT COUNT(*)::int FROM piece_photos) AS piece_photos_created,
            (SELECT COUNT(*)::int FROM categories WHERE slug IS NOT NULL) AS categories_with_slug,
            (SELECT COUNT(*)::int FROM site_settings) AS site_settings_rows
        `)
        console.log('003_public_catalogue summary:', {
          pieces_before: beforePiecesRes?.rows[0]?.pieces ?? 0,
          ...pubSummary.rows[0],
        })
      }

      await client.query('COMMIT')
      console.log(`Migration applied successfully: ${version}`)
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      throw err
    }
  }
} finally {
  await client.end()
}
