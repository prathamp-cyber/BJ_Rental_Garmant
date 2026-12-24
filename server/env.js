import dotenv from 'dotenv'
import path from 'node:path'
import { getConfig } from './config.js'

// Load .env.local first (takes precedence), then fall back to .env for missing keys
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

export { getConfig } from './config.js'

export function validateStartupEnv() {
  const cfg = getConfig()
  if (!cfg.ok) {
    const names = cfg.missingOrInvalidVars.join(', ')
    throw new Error(
      `Fatal: incomplete or invalid server configuration (${names}).`
    )
  }
  return cfg
}
