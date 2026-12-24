import readline from 'node:readline/promises'

const FORBIDDEN_PASSWORD_FLAG_RE =
  /^(?:--?(?:password|owner[-_]?password|passwd|pass|pw))(?:=|$)/i

export function assertNoCliPassword(argv = process.argv.slice(2)) {
  for (const arg of argv) {
    if (FORBIDDEN_PASSWORD_FLAG_RE.test(String(arg || '').trim())) {
      console.error(
        'Refused: Do not pass the owner password as a command-line argument. Set OWNER_PASSWORD_PLAIN via environment variable instead.'
      )
      process.exit(1)
    }
  }
}

export function maskDatabaseHost(rawDatabaseUrl = process.env.DATABASE_URL) {
  let cleaned = String(rawDatabaseUrl ?? '').trim()
  if (
    (cleaned.length >= 2 && cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.length >= 2 && cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim()
  }
  if (!cleaned) {
    return '(not set locally — remote server DB)'
  }
  try {
    const u = new URL(cleaned)
    const host = u.hostname
    if (!host) return '(unknown host)'
    if (host === 'localhost' || host === '127.0.0.1') return host
    const parts = host.split('.')
    const first = parts[0]
    const maskedFirst = first.length > 4 ? `${first.slice(0, 4)}***` : '***'
    if (parts.length <= 2) {
      return `${maskedFirst}${parts.length === 2 ? `.${parts[1]}` : ''}`
    }
    return `${maskedFirst}.***.${parts.slice(-2).join('.')}`
  } catch {
    return '(invalid DATABASE_URL)'
  }
}

export function printTargetBanner({ scriptName, baseUrl }) {
  const maskedHost = maskDatabaseHost()
  console.log(`[${scriptName}] Target API Base URL : ${baseUrl}`)
  console.log(`[${scriptName}] Masked DB Host      : ${maskedHost}`)
  return maskedHost
}

export async function confirmWriteOrExit({ scriptName, baseUrl, force = false }) {
  printTargetBanner({ scriptName, baseUrl })
  if (force) {
    console.log(`[${scriptName}] --force specified; proceeding without interactive prompt.`)
    return
  }

  const rl = readline.createInterface({
    input: process.stdin,
  })
  const lineIter = rl[Symbol.asyncIterator]()
  try {
    process.stdout.write('Type "yes" to proceed with writes to this target: ')
    const answer = (await lineIter.next()).value ?? ''
    if (answer.trim() !== 'yes') {
      console.error('Aborted: confirmation did not match "yes".')
      process.exit(1)
    }
  } finally {
    rl.close()
  }
}
