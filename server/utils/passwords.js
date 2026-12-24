export const MIN_PASSWORD_LENGTH = 12

export const COMMON_WEAK_PASSWORDS = new Set([
  'admin',
  'admin123',
  'admin@123',
  'administrator',
  'password',
  'password123',
  'passw0rd',
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  'welcome',
  'welcome123',
  'letmein',
  'changeme',
  'abc12345',
  'iloveyou',
  'bjrentalhub',
  'bjrental123',
])

export function isCommonWeakPassword(password) {
  const raw = String(password ?? '')
  const lower = raw.toLowerCase()
  const trimmedLower = lower.trim()
  return COMMON_WEAK_PASSWORDS.has(lower) || COMMON_WEAK_PASSWORDS.has(trimmedLower)
}

export function validatePasswordStrength(password) {
  const raw = String(password ?? '')
  const tooShort = raw.length < MIN_PASSWORD_LENGTH
  const isCommon = isCommonWeakPassword(raw)
  const reasons = []
  if (tooShort) {
    reasons.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`)
  }
  if (isCommon) {
    reasons.push('Password is in the list of commonly guessed passwords.')
  }
  return {
    ok: !tooShort && !isCommon,
    tooShort,
    isCommon,
    reasons,
  }
}
