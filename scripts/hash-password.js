import bcrypt from 'bcryptjs'
import { validatePasswordStrength } from '../server/utils/passwords.js'

const rawArgs = process.argv.slice(2)
const allowWeak = rawArgs.includes('--allow-weak')
const password = rawArgs.find((arg) => arg !== '--allow-weak')

if (!password) {
  console.error('Usage: npm run hash-password -- "<your-password>" [--allow-weak]')
  process.exit(1)
}

const strength = validatePasswordStrength(password)
if (!strength.ok) {
  if (!allowWeak) {
    console.error('Error: Weak password rejected:')
    for (const reason of strength.reasons) {
      console.error(`  - ${reason}`)
    }
    console.error(
      'Choose a stronger passphrase (at least 12 characters), or pass --allow-weak explicitly.'
    )
    process.exit(1)
  }

  console.warn(
    'WARNING: Generating hash for a weak password (--allow-weak). Rotate OWNER_PASSWORD_HASH before sharing this site.'
  )
}

const hash = await bcrypt.hash(password, 12)
console.log(hash)
