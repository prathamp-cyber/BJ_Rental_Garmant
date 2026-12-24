import React from 'react'
import { Helmet } from 'react-helmet-async'
import { SHOP_CONFIG, SITE_ORIGIN } from '../../config/shop'

function toAbsoluteUrl(value, origin) {
  if (!value) return ''
  if (value.startsWith('http://') || value.startsWith('https://')) return value
  return `${origin}${value.startsWith('/') ? value : `/${value}`}`
}

export default function PublicSeo({
  title,
  description,
  canonicalPath,
  image,
  ogType = 'website',
  noindex = false,
  noindexFollow = false,
  jsonLd = null,
}) {
  const canonicalUrl = canonicalPath
    ? `${SITE_ORIGIN}${canonicalPath === '/' ? '/' : canonicalPath}`
    : undefined
  const ogImage = image ? toAbsoluteUrl(image, SITE_ORIGIN) : `${SITE_ORIGIN}/og-share-image.png`
  const jsonItems = Array.isArray(jsonLd) ? jsonLd.filter(Boolean) : jsonLd ? [jsonLd] : []
  const robotsContent = noindex
    ? 'noindex,nofollow'
    : noindexFollow
      ? 'noindex,follow'
      : 'index,follow'

  return (
    <Helmet>
      <html lang="en-IN" />
      {title && <title>{title}</title>}
      {description && <meta name="description" content={description} />}
      {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
      <meta name="robots" content={robotsContent} />
      <meta property="og:site_name" content={SHOP_CONFIG.name} />
      <meta property="og:locale" content="en_IN" />
      {title && <meta property="og:title" content={title} />}
      {description && <meta property="og:description" content={description} />}
      {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}
      <meta property="og:image" content={ogImage} />
      <meta property="og:type" content={ogType} />
      <meta name="twitter:card" content="summary_large_image" />
      {title && <meta name="twitter:title" content={title} />}
      {description && <meta name="twitter:description" content={description} />}
      <meta name="twitter:image" content={ogImage} />
      {jsonItems.map((schema, idx) => (
        <script key={idx} type="application/ld+json">
          {JSON.stringify(schema)}
        </script>
      ))}
    </Helmet>
  )
}
