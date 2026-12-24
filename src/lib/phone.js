/**
 * Strip non-numeric characters and cap phone input at 10 digits.
 * Strips an explicit "+91" country-code prefix if pasted or autofilled.
 */
export function sanitizePhoneInput(value) {
  let raw = String(value ?? '').trim()
  if (raw.startsWith('+91')) {
    raw = raw.slice(3)
  }
  return raw.replace(/\D/g, '').slice(0, 10)
}

/**
 * Extract up to 10 digits when populating an existing saved customer phone.
 */
export function normalizeStoredPhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  return digits.length > 10 ? digits.slice(-10) : digits
}
