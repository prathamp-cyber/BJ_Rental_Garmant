const IST_TIMEZONE = 'Asia/Kolkata'

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * Returns today's date as YYYY-MM-DD in Asia/Kolkata (IST), avoiding UTC drift.
 */
export function todayLocalIST() {
  return istDateFormatter.format(new Date())
}

/**
 * Returns a date offset by `days` from today in Asia/Kolkata (IST) as YYYY-MM-DD.
 */
export function addDaysLocalIST(days) {
  const todayStr = todayLocalIST()
  const [y, m, d] = todayStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  const yyyy = dt.getUTCFullYear()
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(dt.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/**
 * Parses a YYYY-MM-DD string as a local calendar Date without UTC shift.
 */
export function parseLocalDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  const [, y, m, d] = match.map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Returns whole calendar days from startDateStr to endDateStr (YYYY-MM-DD).
 * Uses UTC midnight on pure calendar components to avoid DST or timezone drift.
 */
export function daysBetween(startDateStr, endDateStr) {
  const startMatch = typeof startDateStr === 'string' && startDateStr.match(/^(\d{4})-(\d{2})-(\d{2})/)
  const endMatch = typeof endDateStr === 'string' && endDateStr.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!startMatch || !endMatch) return 0

  const startUtc = Date.UTC(Number(startMatch[1]), Number(startMatch[2]) - 1, Number(startMatch[3]))
  const endUtc = Date.UTC(Number(endMatch[1]), Number(endMatch[2]) - 1, Number(endMatch[3]))
  return Math.round((endUtc - startUtc) / 86400000)
}
