export const STANDARD_LETTER_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL']
export const NUMERIC_GARMENT_SIZES = ['36', '38', '40', '42', '44', '46']
export const FREE_SIZE_LABEL = 'Free Size'
export const ACCESSORY_CATEGORY_SLUGS = new Set(['accessories'])

const DISPLAY_ORDER = [
  ...STANDARD_LETTER_SIZES,
  ...NUMERIC_GARMENT_SIZES,
  FREE_SIZE_LABEL,
]

const ORDER_INDEX = new Map(DISPLAY_ORDER.map((val, idx) => [val.toLowerCase(), idx]))

export function normalizeSizeLabel(raw) {
  const collapsed = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (!collapsed) return ''

  const lower = collapsed.toLowerCase()
  if (lower === 'free' || lower === 'free size' || lower === 'freesize' || lower === 'one size') {
    return FREE_SIZE_LABEL
  }
  if (lower === 'none' || lower === 'n/a' || lower === 'na' || lower === '-') {
    return ''
  }

  const upper = collapsed.toUpperCase()
  if (STANDARD_LETTER_SIZES.includes(upper)) {
    return upper
  }

  return collapsed.slice(0, 32)
}

export function sortSizesForDisplay(sizes = []) {
  return [...sizes].sort((a, b) => {
    const idxA = ORDER_INDEX.get(String(a).toLowerCase())
    const idxB = ORDER_INDEX.get(String(b).toLowerCase())
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB
    if (idxA !== undefined) return -1
    if (idxB !== undefined) return 1
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
  })
}

export function normalizeSizesList(input) {
  const rawItems = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : []

  const seenLower = new Set()
  const unique = []

  for (const item of rawItems) {
    const normalized = normalizeSizeLabel(item)
    if (!normalized) continue
    const key = normalized.toLowerCase()
    if (seenLower.has(key)) continue
    seenLower.add(key)
    unique.push(normalized)
    if (unique.length >= 16) break
  }

  return sortSizesForDisplay(unique)
}

export function resolvePieceSizeFields({ size, available_sizes, sizes } = {}) {
  const explicitArray = Array.isArray(available_sizes)
    ? available_sizes
    : Array.isArray(sizes)
      ? sizes
      : null

  if (explicitArray !== null) {
    const normalizedList = normalizeSizesList(explicitArray)
    return {
      available_sizes: normalizedList,
      size: normalizedList.join(', '),
    }
  }

  if (size !== undefined) {
    const normalizedList = normalizeSizesList(String(size || ''))
    return {
      available_sizes: normalizedList,
      size: normalizedList.join(', '),
    }
  }

  return null
}
