import fs from 'node:fs'
import path from 'node:path'
import ws from 'ws'
import { Client, neonConfig } from '@neondatabase/serverless'
import '../server/env.js'

neonConfig.webSocketConstructor = ws

const SCHEMA_PATH = path.resolve(process.cwd(), 'db', 'schema.sql')
const unpooled = (process.env.DATABASE_URL_UNPOOLED || '').trim()
const pooled = (process.env.DATABASE_URL || '').trim()
const connectionString = unpooled || pooled

if (!connectionString || /^psql\b/i.test(connectionString)) {
  console.error(
    'Error: Set DATABASE_URL_UNPOOLED (preferred for schema DDL) or DATABASE_URL in .env.local before running db:setup.'
  )
  process.exit(1)
}

if (!unpooled) {
  console.warn(
    'Notice: DATABASE_URL_UNPOOLED is not set; falling back to DATABASE_URL for schema setup.'
  )
}

if (!fs.existsSync(SCHEMA_PATH)) {
  console.error(`Error: Schema file not found at ${SCHEMA_PATH}`)
  process.exit(1)
}

let dbHost = '<unknown>'
try {
  const parsed = new URL(connectionString)
  dbHost = `${parsed.hostname}${parsed.pathname}`
} catch {
  console.error('Error: Database connection string is not a valid postgres:// URL.')
  process.exit(1)
}

const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8')
const client = new Client({ connectionString })

await client.connect()

try {
  const preCheck = await client.query(`
    SELECT count(*)::int AS existing_tables
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `)
  const existingCount = preCheck.rows[0]?.existing_tables ?? 0
  if (existingCount > 0) {
    console.log(
      `Target database (${dbHost}) already contains ${existingCount} table(s); applying schema idempotently...`
    )
  } else {
    console.log(`Initializing empty database (${dbHost}) from db/schema.sql...`)
  }

  await client.query('BEGIN')
  try {
    await client.query(`SET LOCAL lock_timeout = '10s'`)
    await client.query(`SET LOCAL statement_timeout = '120s'`)
    await client.query(schemaSql)
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  }

  const postCheck = await client.query(`
    SELECT
      (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tables,
      (SELECT count(*)::int FROM information_schema.views WHERE table_schema = 'public') AS views,
      (SELECT shop_name FROM site_settings WHERE id = 1) AS shop_name
  `)

  console.log('Schema setup complete:', postCheck.rows[0])
} finally {
  await client.end()
}
