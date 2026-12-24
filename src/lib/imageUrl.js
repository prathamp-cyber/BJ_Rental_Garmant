export function imageUrl(url) {
  if (!url || typeof url !== 'string') return ''

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return url
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return url
  }

  // Always serve original unmodified image URL without lossy CDN resizing or recompression
  if (parsed.searchParams.has('tr')) {
    parsed.searchParams.delete('tr')
    return parsed.toString()
  }
  return url
}

export function blurPlaceholderUrl() {
  return ''
}

/**
 * Generates responsive ImageKit srcset entries for listing thumbnails without upscaling (c-at_max)
 * and with maximum quality (q-100). Returns undefined for non-ImageKit URLs or when no widths are given.
 */
export function buildSrcSet(url, widths = []) {
  if (!url || typeof url !== 'string' || !Array.isArray(widths) || widths.length === 0) {
    return undefined
  }

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }

  if (!parsed.hostname.endsWith('imagekit.io')) {
    return undefined
  }

  const cleanWidths = Array.from(
    new Set(widths.map((w) => Number(w)).filter((w) => Number.isFinite(w) && w >= 160))
  ).sort((a, b) => a - b)

  if (cleanWidths.length === 0) return undefined

  return cleanWidths
    .map((w) => {
      const next = new URL(parsed.toString())
      next.searchParams.set('tr', `w-${w},c-at_max,q-100`)
      return `${next.toString()} ${w}w`
    })
    .join(', ')
}
