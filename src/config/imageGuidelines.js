/**
 * Recommended image dimensions, aspect ratios, and non-blocking upload guidance
 * for BJ Rental's storefront and admin portal.
 */

export const IMAGE_GUIDELINES = {
  hero_desktop: {
    label: 'Homepage Hero Banner (Desktop)',
    recommended: '1920 × 900 px',
    ratio: '16:7.5',
    targetRatio: 1920 / 900,
    minWidth: 1280,
    minHeight: 600,
    formats: 'WebP, JPEG, PNG',
    note: 'Keep important text and subjects within the central safe area.',
  },
  hero_mobile: {
    label: 'Homepage Hero Banner (Mobile)',
    recommended: '1080 × 1440 px',
    ratio: '3:4',
    targetRatio: 1080 / 1440,
    minWidth: 720,
    minHeight: 960,
    formats: 'WebP, JPEG, PNG',
    note: 'Portrait framing for mobile screens.',
  },
  category: {
    label: 'Category Head Images',
    recommended: '1000 × 1200 px',
    ratio: '5:6',
    targetRatio: 1000 / 1200,
    minWidth: 600,
    minHeight: 720,
    formats: 'WebP, JPEG, PNG',
    note: 'Keep the main subject centred.',
  },
  product: {
    label: 'Product / Garment Images',
    recommended: '1200 × 1500 px',
    ratio: '4:5',
    targetRatio: 1200 / 1500,
    minWidth: 800,
    minHeight: 1000,
    formats: 'WebP, JPEG, PNG',
    note: 'Use clear, high-resolution garment photography. Avoid screenshots and heavily compressed images.',
  },
  new_arrivals: {
    label: 'New Arrivals Images',
    recommended: '1200 × 1500 px',
    ratio: '4:5',
    targetRatio: 1200 / 1500,
    minWidth: 800,
    minHeight: 1000,
    formats: 'WebP, JPEG, PNG',
    note: 'Portrait 4:5 garment photography.',
  },
  product_gallery: {
    label: 'Product Detail Gallery',
    recommended: '1600 × 2000 px',
    ratio: '4:5',
    targetRatio: 1600 / 2000,
    minWidth: 1000,
    minHeight: 1250,
    formats: 'WebP, JPEG, PNG',
    note: 'High resolution recommended for zoomed garment inspection.',
  },
  about_main: {
    label: 'About Us Main Image',
    recommended: '1600 × 1200 px',
    ratio: '4:3',
    targetRatio: 4 / 3,
    minWidth: 1000,
    minHeight: 750,
    formats: 'WebP, JPEG, PNG',
  },
  about_supporting: {
    label: 'About Us Supporting Images',
    recommended: '1200 × 900 px',
    ratio: '4:3',
    targetRatio: 4 / 3,
    minWidth: 800,
    minHeight: 600,
    formats: 'WebP, JPEG, PNG',
  },
  reviews: {
    label: 'Reviews / Customer Photos',
    recommended: '1000 × 1000 px',
    ratio: '1:1',
    targetRatio: 1,
    minWidth: 600,
    minHeight: 600,
    formats: 'WebP, JPEG, PNG',
  },
  logo: {
    label: 'Logo',
    recommended: 'SVG preferred; PNG 1000 × 1000 px',
    ratio: '1:1',
    targetRatio: 1,
    minWidth: 500,
    minHeight: 500,
    formats: 'SVG, PNG',
  },
  thumbnail: {
    label: 'Small Product Thumbnails',
    recommended: '400 × 500 px',
    ratio: '4:5',
    targetRatio: 4 / 5,
    minWidth: 320,
    minHeight: 400,
    formats: 'WebP, JPEG, PNG',
  },
  promo_banner: {
    label: 'Promotional / Website Banners',
    recommended: '1920 × 700 px',
    ratio: '2.74:1',
    targetRatio: 1920 / 700,
    minWidth: 1280,
    minHeight: 460,
    formats: 'WebP, JPEG, PNG',
  },
}

export function formatFileSize(bytes) {
  const n = Number(bytes || 0)
  if (!Number.isFinite(n) || n <= 0) return '0 KB'
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(n / 1024))} KB`
}

function gcd(a, b) {
  let x = Math.abs(Math.round(a))
  let y = Math.abs(Math.round(b))
  while (y) {
    const t = y
    y = x % y
    x = t
  }
  return x || 1
}

export function formatAspectRatio(width, height) {
  if (!width || !height) return '—'
  const d = gcd(width, height)
  const rw = Math.round(width / d)
  const rh = Math.round(height / d)
  if (rw <= 20 && rh <= 20) return `${rw}:${rh}`
  return `${(width / height).toFixed(2)}:1`
}

export function evaluateUploadAgainstSpec(file, width, height, placement = 'product') {
  const spec = IMAGE_GUIDELINES[placement] || IMAGE_GUIDELINES.product
  const filename = file?.name || 'image'
  const sizeBytes = Number(file?.size || 0)
  const sizeLabel = formatFileSize(sizeBytes)
  const ratioLabel = formatAspectRatio(width, height)

  if (!width || !height) {
    return {
      filename,
      width: null,
      height: null,
      sizeBytes,
      sizeLabel,
      ratioLabel: '—',
      matchesRecommendation: true,
      warning: null,
    }
  }

  const lowRes = width < spec.minWidth || height < spec.minHeight
  const actualRatio = width / height
  const ratioDiff = Math.abs(actualRatio - spec.targetRatio) / spec.targetRatio
  const ratioMismatch = ratioDiff > 0.25

  let warning = null
  if (lowRes && ratioMismatch) {
    warning = `Uploaded ${width} × ${height} px (${ratioLabel}). Recommended: ${spec.recommended} (${spec.ratio}) for best sharpness and framing.`
  } else if (lowRes) {
    warning = `Lower resolution (${width} × ${height} px). Recommended: ${spec.recommended} for crisp display.`
  } else if (ratioMismatch) {
    warning = `Aspect ratio is ${ratioLabel}; recommended is ${spec.ratio} (${spec.recommended}). Subject may crop slightly.`
  }

  return {
    filename,
    width,
    height,
    sizeBytes,
    sizeLabel,
    ratioLabel,
    matchesRecommendation: !lowRes && !ratioMismatch,
    warning,
  }
}
