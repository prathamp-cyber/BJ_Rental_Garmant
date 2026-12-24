import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import { chromium } from 'playwright'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true })
dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true })

const WEB_BASE = (process.env.WEB_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const API_BASE = (process.env.API_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '')
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'screenshots/mobile-audit')

const VIEWPORTS = [
  { name: '320x640', width: 320, height: 640, isMobile: true, hasTouch: true },
  { name: '360x740', width: 360, height: 740, isMobile: true, hasTouch: true },
  { name: '375x812', width: 375, height: 812, isMobile: true, hasTouch: true },
  { name: '390x844', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: '412x915', width: 412, height: 915, isMobile: true, hasTouch: true },
  { name: '768x1024', width: 768, height: 1024, isMobile: true, hasTouch: true },
  { name: '1280x800', width: 1280, height: 800, isMobile: false, hasTouch: false },
]

function sanitizeKey(route) {
  return (
    route
      .replace(/^\//, '')
      .replace(/[/?&=:#]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'home'
  )
}

async function fetchJsonSafe(url) {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

async function inspectCurrentPage(page, route, vp) {
  await page.waitForLoadState('load', { timeout: 8000 }).catch(() => {})
  await page.waitForLoadState('networkidle', { timeout: 3500 }).catch(() => {})
  await page.waitForTimeout(350)

  return page.evaluate(
    ({ isTouchViewport, vpWidth }) => {
      const issues = []

      // 1. Horizontal scroll check
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth
      if (docOverflow > 1) {
        issues.push(`Horizontal overflow: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${window.innerWidth}`)
      }

      // Helper: check if an element is inside an intentionally scrollable horizontal container
      const insideHorizontalScroller = (el) => {
        let cur = el.parentElement
        while (cur && cur !== document.body) {
          const st = getComputedStyle(cur)
          if (
            (st.overflowX === 'auto' || st.overflowX === 'scroll') &&
            cur.clientWidth <= window.innerWidth + 1
          ) {
            return true
          }
          cur = cur.parentElement
        }
        return false
      }

      const isVisible = (el) => {
        if (el.closest('[aria-hidden="true"]')) return false
        const rect = el.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) return false
        const st = getComputedStyle(el)
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) {
          return false
        }
        return true
      }

      const isImageClippedByAncestor = (el) => {
        if (el.tagName.toLowerCase() !== 'img') return false
        let cur = el.parentElement
        while (cur && cur !== document.body) {
          const st = getComputedStyle(cur)
          if (st.overflowX === 'hidden' || st.overflowX === 'clip') {
            return cur.getBoundingClientRect().right <= vpWidth + 2
          }
          cur = cur.parentElement
        }
        return false
      }

      // 2. Right-edge overflow check
      const overflowEls = []
      const candidates = document.querySelectorAll(
        'header, main, footer, section, nav, form, table, button, a, input, select, textarea, h1, h2, h3, p, img'
      )
      for (const el of candidates) {
        if (!isVisible(el)) continue
        if (insideHorizontalScroller(el)) continue
        if (isImageClippedByAncestor(el)) continue
        const rect = el.getBoundingClientRect()
        if (rect.right > vpWidth + 2 && rect.left < vpWidth) {
          overflowEls.push(
            `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).trim().split(/\s+/)[0] : ''}(right=${Math.round(rect.right)})`
          )
        }
      }
      if (overflowEls.length > 0) {
        issues.push(`Elements overflowing right edge (${overflowEls.length}): ${overflowEls.slice(0, 3).join(', ')}`)
      }

      // 3. Clipped text check (unintended overflow:hidden clipping without ellipsis utility)
      const clippedTexts = []
      for (const el of document.querySelectorAll('h1, h2, h3, h4, p, button, a, label, span')) {
        if (!isVisible(el)) continue
        const cls = String(el.className || '')
        if (cls.includes('truncate') || cls.includes('line-clamp') || cls.includes('sr-only')) continue
        if (insideHorizontalScroller(el)) continue
        const st = getComputedStyle(el)
        if (st.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 3 && el.children.length === 0) {
          const text = (el.textContent || '').trim().slice(0, 28)
          if (text) clippedTexts.push(`"${text}" (${el.scrollWidth}>${el.clientWidth})`)
        }
      }
      if (clippedTexts.length > 0) {
        issues.push(`Clipped text (${clippedTexts.length}): ${clippedTexts.slice(0, 3).join(', ')}`)
      }

      // 4. Touch tap target check on mobile/tablet viewports (< 1024px)
      if (isTouchViewport) {
        const smallTargets = []
        const interactive = document.querySelectorAll(
          'button, a[href], input:not([type="hidden"]):not(.sr-only), select, textarea'
        )
        for (const el of interactive) {
          if (!isVisible(el)) continue
          const st = getComputedStyle(el)
          if (st.position === 'fixed' && Number(el.tabIndex) === -1) continue
          // Inline text links inside prose paragraphs are exempt; standalone buttons, nav links, inputs, controls must be >= 44px
          const parentTag = el.parentElement?.tagName?.toLowerCase()
          const isProseLink =
            el.tagName.toLowerCase() === 'a' && (parentTag === 'p' || parentTag === 'dd')
          if (isProseLink) continue

          const rect = el.getBoundingClientRect()
          if (rect.height < 43.5 || rect.width < 43.5) {
            const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || el.tagName).trim().slice(0, 24)
            smallTargets.push(`${el.tagName.toLowerCase()}[${label}](${Math.round(rect.width)}x${Math.round(rect.height)})`)
          }
        }
        if (smallTargets.length > 0) {
          issues.push(`Small tap targets <44px (${smallTargets.length}): ${smallTargets.slice(0, 5).join(', ')}`)
        }
      }

      // 5. Form input font-size >= 16px on mobile/tablet viewports (< 1024px) to prevent iOS zoom
      if (isTouchViewport) {
        const smallInputs = []
        for (const el of document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not(.sr-only), select, textarea')) {
          if (!isVisible(el)) continue
          const fsPx = parseFloat(getComputedStyle(el).fontSize || '16')
          if (fsPx < 15.9) {
            smallInputs.push(`${el.tagName.toLowerCase()}[${el.name || el.type || ''}](${fsPx}px)`)
          }
        }
        if (smallInputs.length > 0) {
          issues.push(`Inputs <16px font-size (${smallInputs.length}): ${smallInputs.slice(0, 4).join(', ')}`)
        }
      }

      // 6. Image layout sizing / aspect ratio guard
      const badImages = []
      for (const img of document.querySelectorAll('img')) {
        if (!isVisible(img)) continue
        const hasAttr = img.hasAttribute('width') && img.hasAttribute('height')
        const parentSt = img.parentElement ? getComputedStyle(img.parentElement) : null
        const hasAspect =
          (parentSt?.aspectRatio && parentSt.aspectRatio !== 'auto') ||
          (getComputedStyle(img).aspectRatio && getComputedStyle(img).aspectRatio !== 'auto') ||
          String(img.className).includes('w-full') ||
          String(img.className).includes('max-h-')
        if (!hasAttr && !hasAspect) {
          badImages.push(img.getAttribute('src') || 'img')
        }
      }
      if (badImages.length > 0) {
        issues.push(`Images missing explicit size/aspect (${badImages.length}): ${badImages.slice(0, 3).join(', ')}`)
      }

      return issues
    },
    { isTouchViewport: vp.isMobile, vpWidth: vp.width }
  )
}

async function runAudit() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })

  // Discover dynamic category & product slugs cleanly
  const [catsPayload, prodsPayload] = await Promise.all([
    fetchJsonSafe(`${API_BASE}/api/public/categories`),
    fetchJsonSafe(`${API_BASE}/api/public/products?pageSize=5`),
  ])
  const firstCat = catsPayload?.data?.[0]?.slug || 'bridal-lehengas'
  const firstProd = prodsPayload?.data?.[0]?.slug || 'crimson-zardozi-bridal-lehenga'

  const publicRoutes = [
    '/',
    '/collections',
    `/collections?category=${encodeURIComponent(firstCat)}`,
    ...(firstProd ? [`/product/${encodeURIComponent(firstProd)}`] : []),
    '/about',
    '/contact',
    '/audit-not-found-404',
  ]

  const browser = await chromium.launch({ headless: true })
  const allResults = []
  let hardFailures = 0

  try {
    // Run Public Routes + /admin/login across all 7 viewports
    const routesToAudit = [...publicRoutes, '/admin/login']

    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.isMobile,
        hasTouch: vp.hasTouch,
        deviceScaleFactor: vp.isMobile ? 2 : 1,
      })
      const page = await context.newPage()

      for (const route of routesToAudit) {
        const consoleErrors = []
        const failedRequests = []
        let expectedAuth401Seen = false
        const onConsole = (msg) => {
          if (msg.type() === 'error') {
            const text = msg.text()
            if (expectedAuth401Seen && text.includes('status of 401')) {
              expectedAuth401Seen = false
              return
            }
            consoleErrors.push(text)
          }
        }
        const onPageErr = (err) => consoleErrors.push(err.message)
        const onResponse = (res) => {
          const url = res.url()
          const st = res.status()
          if (st >= 400) {
            const isExpected401 = st === 401 && url.includes('/api/auth/me')
            if (isExpected401) {
              expectedAuth401Seen = true
            } else {
              failedRequests.push(`${st} ${url}`)
            }
          }
        }
        page.on('console', onConsole)
        page.on('pageerror', onPageErr)
        page.on('response', onResponse)

        await page.goto(`${WEB_BASE}${route}`, { waitUntil: 'domcontentloaded' })
        const domIssues = await inspectCurrentPage(page, route, vp)

        page.off('console', onConsole)
        page.off('pageerror', onPageErr)
        page.off('response', onResponse)

        const issues = [
          ...domIssues,
          ...(consoleErrors.length ? [`Console errors: ${consoleErrors.join(' | ')}`] : []),
          ...(failedRequests.length ? [`Failed requests: ${failedRequests.join(' | ')}`] : []),
        ]

        const shotName = `${sanitizeKey(route)}_${vp.name}.png`
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, shotName), fullPage: true })

        if (issues.length > 0) hardFailures += issues.length
        allResults.push({ area: 'public+login', route, viewport: vp.name, issues })
      }
      console.log(`Checked viewport ${vp.name} (${routesToAudit.length} routes)`)

      await context.close()
    }

    // Mobile Interaction Tests at 375x812
    const ixCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    })
    const ixPage = await ixCtx.newPage()
    const interactionLogs = []

    // A) Public drawer open & close + footer clearance check
    await ixPage.goto(`${WEB_BASE}/`, { waitUntil: 'load' })
    await ixPage.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
    const openMenuBtn = ixPage.getByRole('button', { name: /open menu/i })
    await openMenuBtn.click()
    await ixPage.waitForSelector('#mobile-nav-drawer', { state: 'visible' })
    const drawerBox = await ixPage.locator('#mobile-nav-drawer').boundingBox()
    await ixPage.keyboard.press('Escape')
    await ixPage.waitForTimeout(300)
    const drawerClosedCount = await ixPage.locator('#mobile-nav-drawer').count()
    interactionLogs.push({
      test: 'Public Mobile Drawer Open/Escape Close',
      ok: Boolean(drawerBox && drawerClosedCount === 0),
    })

    // Footer visibility above sticky mobile bar
    await ixPage.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await ixPage.waitForTimeout(250)
    const footerOverlap = await ixPage.evaluate(() => {
      const footerEl = document.querySelector('footer a[href="/contact"]') || document.querySelector('footer')
      const stickyBar = document.querySelector('div.fixed.bottom-0')
      if (!footerEl || !stickyBar) return false
      const lRect = footerEl.getBoundingClientRect()
      const bRect = stickyBar.getBoundingClientRect()
      return lRect.bottom > bRect.top + 2
    })
    interactionLogs.push({
      test: 'Footer clears mobile sticky bottom bar',
      ok: !footerOverlap,
    })
    if (footerOverlap) hardFailures += 1

    // B) Collections chips scroll & filter selection
    await ixPage.goto(`${WEB_BASE}/collections`, { waitUntil: 'load' })
    await ixPage.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
    const firstCatName = catsPayload?.data?.[0]?.name || 'Safa'
    const chipCount = await ixPage.locator(`button:has-text("${firstCatName}")`).count()
    let filterWorked = true
    if (chipCount > 0) {
      await ixPage.locator(`button:has-text("${firstCatName}")`).first().click()
      await ixPage.waitForTimeout(350)
      filterWorked = ixPage.url().includes('/collections/')
    }
    interactionLogs.push({ test: 'Collections chip filter navigation', ok: filterWorked })
    if (!filterWorked) hardFailures += 1

    // C) Contact page Callback form validation & button clearance above sticky mobile bar
    await ixPage.goto(`${WEB_BASE}/contact`, { waitUntil: 'load' })
    await ixPage.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
    await ixPage.locator('button:has-text("Request a Callback")').scrollIntoViewIfNeeded()
    const submitOverlap = await ixPage.evaluate(() => {
      const btn = document.querySelector('form button[type="submit"]')
      const stickyBar = document.querySelector('div.fixed.bottom-0')
      if (!btn || !stickyBar) return false
      const br = btn.getBoundingClientRect()
      const sr = stickyBar.getBoundingClientRect()
      return br.bottom > sr.top + 2 && window.scrollY + window.innerHeight >= document.body.scrollHeight - 2
    })
    await ixPage.locator('input[id^="enq-name"]').fill('Test Guest')
    await ixPage.locator('input[id^="enq-phone"]').fill('123')
    await ixPage.locator('form button[type="submit"]').click()
    const validationVisible = await ixPage.locator('[role="alert"]').isVisible()
    interactionLogs.push({
      test: 'Callback validation + sticky bar clearance',
      ok: validationVisible && !submitOverlap,
    })
    if (!validationVisible || submitOverlap) hardFailures += 1

    // D) Product page gallery & Lightbox open/close if published product exists
    if (firstProd) {
      await ixPage.goto(`${WEB_BASE}/product/${encodeURIComponent(firstProd)}`, { waitUntil: 'load' })
      await ixPage.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
      const enlargeBtn = ixPage.getByRole('button', { name: /open full-screen photo viewer/i })
      if ((await enlargeBtn.count()) > 0) {
        await enlargeBtn.click()
        await ixPage.waitForTimeout(250)
        const lbDialog = ixPage.locator('[role="dialog"]')
        const lbVisible = await lbDialog.isVisible()
        const bodyOverflowOpen = await ixPage.evaluate(() => document.body.style.overflow)
        await ixPage.keyboard.press('Escape')
        await ixPage.waitForTimeout(320)
        const lbAfter = await lbDialog.count()
        interactionLogs.push({
          test: 'Product lightbox open/lock/Escape close',
          ok: lbVisible && bodyOverflowOpen === 'hidden' && lbAfter === 0,
        })
        if (!(lbVisible && bodyOverflowOpen === 'hidden' && lbAfter === 0)) hardFailures += 1
      }
    }

    await ixCtx.close()

    // Admin Routes Audit (only if OWNER_PASSWORD_PLAIN is provided)
    const ownerEmail = (process.env.OWNER_EMAIL || '').trim()
    const ownerPass = process.env.OWNER_PASSWORD_PLAIN
    if (!ownerPass || !ownerEmail) {
      console.log('\n[ADMIN AUDIT SKIPPED]: OWNER_PASSWORD_PLAIN is not set.')
      console.log('Run admin mobile audit in PowerShell with:')
      console.log('  $env:OWNER_PASSWORD_PLAIN="your-owner-password"')
      console.log('  node scripts/mobile-audit.js')
    } else {
      // Obtain first piece & booking ID via authenticated API cookie (never log password)
      const loginRes = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ownerEmail, password: ownerPass }),
      })
      if (!loginRes.ok) {
        throw new Error(`Admin API login failed (${loginRes.status})`)
      }
      const rawCookies =
        typeof loginRes.headers.getSetCookie === 'function'
          ? loginRes.headers.getSetCookie()
          : [loginRes.headers.get('set-cookie')].filter(Boolean)
      const authPair = rawCookies.map((c) => c.split(';')[0]).find((p) => p.startsWith('auth_token='))
      const piecesData = await (await fetch(`${API_BASE}/api/pieces?page=1&pageSize=1`, { headers: { Cookie: authPair } })).json()
      const bookingsData = await (await fetch(`${API_BASE}/api/bookings?page=1&pageSize=1`, { headers: { Cookie: authPair } })).json()
      const pieceId = piecesData?.data?.[0]?.id
      const bookingId = bookingsData?.data?.[0]?.id

      const adminRoutes = [
        '/admin/dashboard',
        '/admin/inventory',
        '/admin/inventory/new',
        ...(pieceId ? [`/admin/inventory/${pieceId}`] : []),
        '/admin/bookings',
        '/admin/bookings/new',
        ...(bookingId ? [`/admin/bookings/${bookingId}`] : []),
        '/admin/website/hero',
        '/admin/website/settings',
        '/admin/website/enquiries',
      ]

      for (const vp of VIEWPORTS) {
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          isMobile: vp.isMobile,
          hasTouch: vp.hasTouch,
        })
        const page = await ctx.newPage()
        await page.goto(`${WEB_BASE}/admin/login`, { waitUntil: 'networkidle' })
        await page.fill('#owner-email', ownerEmail)
        await page.fill('#owner-password', ownerPass)
        await page.click('button[type="submit"]')
        await page.waitForURL('**/admin/dashboard', { timeout: 10000 })

        for (const rt of adminRoutes) {
          await page.goto(`${WEB_BASE}${rt}`, { waitUntil: 'domcontentloaded' })
          const issues = await inspectCurrentPage(page, rt, vp)
          if (issues.length > 0) hardFailures += issues.length
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, `admin_${sanitizeKey(rt)}_${vp.name}.png`), fullPage: true })
          allResults.push({ area: 'admin', route: rt, viewport: vp.name, issues })
        }
        await ctx.close()
      }
    }

    console.log('\n=== MOBILE INTERACTION TESTS ===')
    for (const ix of interactionLogs) {
      console.log(`  [${ix.ok ? 'PASS' : 'FAIL'}] ${ix.test}`)
    }

    console.log('\n=== MOBILE AUDIT MATRIX ===')
    for (const row of allResults) {
      const status = row.issues.length === 0 ? 'PASS' : `FAIL (${row.issues.length})`
      console.log(`  [${status}] ${row.viewport.padEnd(9)} ${row.route}`)
      for (const iss of row.issues) {
        console.log(`      - ${iss}`)
      }
    }

    console.log(`\nTOTAL CHECKS: ${allResults.length} | HARD FAILURES: ${hardFailures}`)
    console.log(`SCREENSHOTS DIR: ${SCREENSHOT_DIR}`)
    if (hardFailures > 0) {
      process.exitCode = 1
    }
  } finally {
    await browser.close()
  }
}

runAudit().catch((err) => {
  console.error('mobile-audit fatal error:', err.message || err)
  process.exit(1)
})
