export const EMAIL_FORMAT_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const INVALID_CREDENTIALS_MESSAGE =
  'Invalid email or password. Please check your credentials and try again.'

/**
 * Validate admin login inputs.
 * Trims leading/trailing whitespace on email while preserving exact casing,
 * and preserves password characters (spaces, casing, special chars) verbatim.
 */
export function validateLoginCredentials({ email, password, mfaStep = false, totpCode = '' }) {
  const errors = {}
  const trimmedEmail = String(email ?? '').trim()
  const rawPassword = String(password ?? '')

  if (!trimmedEmail) {
    errors.email = 'Email is required.'
  } else if (trimmedEmail.length > 254 || !EMAIL_FORMAT_RE.test(trimmedEmail)) {
    errors.email = 'Please enter a valid email address.'
  }

  if (rawPassword.length === 0) {
    errors.password = 'Password is required.'
  }

  if (mfaStep) {
    const trimmedCode = String(totpCode ?? '').trim()
    if (!/^\d{6}$/.test(trimmedCode)) {
      errors.totpCode = 'Verification code must be 6 digits.'
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    trimmedEmail,
    rawPassword,
  }
}
