import crypto from 'node:crypto'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function decodeBase32(input) {
  const cleaned = String(input || '')
    .toUpperCase()
    .replace(/=+$/g, '')
    .replace(/[^A-Z2-7]/g, '')
  if (!cleaned) return Buffer.alloc(0)

  let bits = 0
  let value = 0
  const bytes = []

  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch)
    if (idx === -1) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

function generateHotp(secretBuf, counter) {
  const counterBuf = Buffer.alloc(8)
  counterBuf.writeBigUInt64BE(BigInt(counter))
  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  return String(codeInt % 1_000_000).padStart(6, '0')
}

/**
 * Verifies a 6-digit RFC 6238 TOTP code against a Base32 secret.
 * Returns { valid, step } so callers can enforce single-use replay protection per step.
 */
export function verifyTotpCode(base32Secret, candidateCode, { window = 1, stepSeconds = 30 } = {}) {
  const code = String(candidateCode ?? '').trim()
  if (!/^\d{6}$/.test(code)) {
    return { valid: false, step: null }
  }

  const secretBuf = decodeBase32(base32Secret)
  if (secretBuf.length < 10) {
    return { valid: false, step: null }
  }

  const currentStep = Math.floor(Date.now() / 1000 / stepSeconds)
  const codeBuf = Buffer.from(code, 'utf8')

  for (let delta = -window; delta <= window; delta += 1) {
    const step = currentStep + delta
    if (step < 0) continue
    const expected = generateHotp(secretBuf, step)
    const expectedBuf = Buffer.from(expected, 'utf8')
    if (
      expectedBuf.length === codeBuf.length &&
      crypto.timingSafeEqual(expectedBuf, codeBuf)
    ) {
      return { valid: true, step }
    }
  }

  return { valid: false, step: null }
}
