import crypto from 'node:crypto'
import '../server/env.js'
import { getConfig } from '../server/config.js'
import { query } from '../server/db.js'
import localLandingSlugs from '../config/localLandingSlugs.json' with { type: 'json' }

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export default async function sitemapHandler(req, res) {
  const requestId = req?.requestId || crypto.randomUUID()
  if (!res.getHeader('X-Request-Id')) {
    res.setHeader('X-Request-Id', requestId)
  }

  try {
    const cfg = getConfig()
    if (!cfg.ok) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      return res
        .status(503)
        .send('<?xml version="1.0" encoding="UTF-8"?><error>Server is not configured</error>')
    }

    const baseUrl = cfg.siteOrigin

    const [categoriesRes, productsRes, settingsRes] = await Promise.all([
      query(
        `SELECT c.slug, MAX(COALESCE(p.updated_at, c.updated_at)) AS lastmod
         FROM categories c
         JOIN pieces p
           ON p.category_id = c.id
          AND p.archived_at IS NULL
          AND p.is_published = true
         WHERE c.is_active = true
         GROUP BY c.id, c.slug
         HAVING COUNT(p.id) > 0
         ORDER BY c.sort_order ASC, c.name ASC`
      ),
      query(
        `SELECT slug, COALESCE(updated_at, published_at, created_at) AS lastmod
         FROM pieces
         WHERE archived_at IS NULL AND is_published = true
         ORDER BY published_at DESC NULLS LAST, created_at DESC`
      ),
      query(`SELECT updated_at FROM site_settings WHERE id = 1`),
    ])

    const settingsLastmod = settingsRes.rows[0]?.updated_at
      ? new Date(settingsRes.rows[0].updated_at).toISOString()
      : null
    const latestCatalogueLastmod =
      productsRes.rows[0]?.lastmod ? new Date(productsRes.rows[0].lastmod).toISOString() : settingsLastmod

    const staticUrls = [
      { loc: `${baseUrl}/`, lastmod: latestCatalogueLastmod, priority: '1.0', changefreq: 'daily' },
      { loc: `${baseUrl}/collections`, lastmod: latestCatalogueLastmod, priority: '0.9', changefreq: 'daily' },
      { loc: `${baseUrl}/about`, lastmod: settingsLastmod, priority: '0.6', changefreq: 'monthly' },
      { loc: `${baseUrl}/reviews`, lastmod: settingsLastmod, priority: '0.7', changefreq: 'weekly' },
      { loc: `${baseUrl}/contact`, lastmod: settingsLastmod, priority: '0.7', changefreq: 'monthly' },
    ]

    const localLandingUrls = localLandingSlugs.map((slug) => ({
      loc: `${baseUrl}${slug}`,
      lastmod: latestCatalogueLastmod,
      priority: '0.85',
      changefreq: 'weekly',
    }))

    const categoryUrls = categoriesRes.rows.map((c) => ({
      loc: `${baseUrl}/collections/${encodeURIComponent(c.slug)}`,
      lastmod: c.lastmod ? new Date(c.lastmod).toISOString() : null,
      priority: '0.8',
      changefreq: 'weekly',
    }))

    const productUrls = productsRes.rows.map((p) => ({
      loc: `${baseUrl}/product/${encodeURIComponent(p.slug)}`,
      lastmod: p.lastmod ? new Date(p.lastmod).toISOString() : null,
      priority: '0.8',
      changefreq: 'weekly',
    }))

    const urls = [...staticUrls, ...localLandingUrls, ...categoryUrls, ...productUrls]
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`

    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
    return res.status(200).send(xml)
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'sitemap_failed',
        requestId,
        message: err?.message || String(err),
      })
    )
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    return res
      .status(500)
      .send('<?xml version="1.0" encoding="UTF-8"?><error>Failed to build sitemap</error>')
  }
}
