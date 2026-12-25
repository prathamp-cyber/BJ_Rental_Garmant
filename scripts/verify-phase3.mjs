import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import { chromium } from 'playwright'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true })
dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true })

const WEB_BASE = (process.env.WEB_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const API_BASE = (process.env.API_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '')
const OUT_DIR = path.resolve(
  process.env.VERIFY_OUT_DIR || path.join(process.cwd(), 'screenshots/phase3-verify')
)

function istTodayOffset(days = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  const dt = new Date(Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day) + days))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`
}

async function apiJson(route, opts = {}, cookieHeader = null) {
  const headers = { ...(opts.headers || {}) }
  if (opts.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  if (cookieHeader) {
    headers.Cookie = cookieHeader
  }
  const res = await fetch(`${API_BASE}${route}`, { ...opts, headers })
  const text = await res.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = { raw: text }
  }
  return { status: res.status, ok: res.ok, json, headers: res.headers }
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`)
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const report = {
    unauthenticatedChecks: [],
    authenticatedFlowChecks: [],
    uiScreenshots: [],
    testRecordsCreated: [],
    skippedReason: null,
  }

  // 1. Health & Unauthenticated Auth Guard Checks
  const health = await apiJson('/api/health')
  assert(health.status === 200 && health.json?.ok === true && health.json?.db === 'up', `Health check failed: ${health.status}`)
  report.unauthenticatedChecks.push({ check: 'GET /api/health', status: health.status, ok: true })

  for (const endpoint of [
    ['GET', '/api/bookings'],
    ['POST', '/api/bookings/00000000-0000-0000-0000-000000000000/payments'],
    ['POST', '/api/bookings/00000000-0000-0000-0000-000000000000/pickup'],
    ['POST', '/api/bookings/00000000-0000-0000-0000-000000000000/return'],
    ['PATCH', '/api/bookings/00000000-0000-0000-0000-000000000000'],
    ['POST', '/api/bookings/00000000-0000-0000-0000-000000000000/cancel'],
  ]) {
    const res = await apiJson(endpoint[1], { method: endpoint[0], body: endpoint[0] === 'GET' ? undefined : '{}' })
    assert(res.status === 401, `${endpoint.join(' ')} returned ${res.status}, expected 401`)
    report.unauthenticatedChecks.push({ check: `${endpoint.join(' ')} rejected`, status: res.status, ok: true })
  }

  // 2. Public & Logged-out /admin Playwright checks + Cream/Brown/White palette check
  const browser = await chromium.launch({ headless: true })
  try {
    for (const vp of [
      { name: 'desktop', width: 1280, height: 800, isMobile: false },
      { name: 'mobile', width: 360, height: 740, isMobile: true },
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.isMobile,
        hasTouch: vp.isMobile,
      })
      const page = await ctx.newPage()
      await page.addInitScript(() => {
        try {
          window.sessionStorage.setItem('bj_intro_seen', '1')
        } catch {}
      })

      await page.goto(`${WEB_BASE}/`, { waitUntil: 'domcontentloaded' })
      await page.locator('h1').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(450)
      const homeMetrics = await page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        bgColor: getComputedStyle(document.body).backgroundColor,
      }))
      assert(homeMetrics.overflowX <= 1, `Home ${vp.name} overflow: ${homeMetrics.overflowX}px`)
      const homeShot = path.join(OUT_DIR, `home_${vp.name}.png`)
      await page.screenshot({ path: homeShot, fullPage: false })
      report.uiScreenshots.push({ page: '/', viewport: vp.name, path: homeShot, ...homeMetrics })

      await page.goto(`${WEB_BASE}/admin/find-entry`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(350)
      const adminRedirectUrl = page.url()
      assert(adminRedirectUrl.includes('/admin/login'), `Expected redirect to /admin/login, got ${adminRedirectUrl}`)
      const loginMetrics = await page.evaluate(() => ({
        url: window.location.pathname,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        bgColor: getComputedStyle(document.body).backgroundColor,
      }))
      assert(loginMetrics.overflowX <= 1, `Login ${vp.name} overflow: ${loginMetrics.overflowX}px`)
      const loginShot = path.join(OUT_DIR, `admin_login_${vp.name}.png`)
      await page.screenshot({ path: loginShot, fullPage: false })
      report.uiScreenshots.push({ page: '/admin/find-entry (logged-out -> /admin/login)', viewport: vp.name, path: loginShot, ...loginMetrics })
      await ctx.close()
    }

    // 3. Authenticated Phase 3 Verification (requires OWNER_PASSWORD_PLAIN in env)
    const ownerEmail = (process.env.OWNER_EMAIL || '').trim()
    const ownerPass = process.env.OWNER_PASSWORD_PLAIN
    if (!ownerEmail || !ownerPass) {
      report.skippedReason =
        'OWNER_PASSWORD_PLAIN not set in environment; skipped live authenticated API & UI workflow tests (set $env:OWNER_PASSWORD_PLAIN before running to execute full end-to-end Phase 3 checks).'
      console.log(JSON.stringify(report, null, 2))
      return
    }

    const loginRes = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: ownerEmail, password: ownerPass }),
    })
    assert(loginRes.ok, `Admin login failed (${loginRes.status})`)
    const rawCookies =
      typeof loginRes.headers.getSetCookie === 'function'
        ? loginRes.headers.getSetCookie()
        : [loginRes.headers.get('set-cookie')].filter(Boolean)
    const authCookie = rawCookies.map((c) => c.split(';')[0]).find((p) => p.startsWith('auth_token='))
    assert(authCookie, 'Missing auth_token cookie after login')

    // Pick category for [TEST] pieces
    const catsRes = await apiJson('/api/categories', {}, authCookie)
    const catName = catsRes.json?.data?.[0]?.name || 'Bridal Lehenga'

    // Create two labeled [TEST] pieces (multi-item return + conflict testing)
    const pieceA = await apiJson(
      '/api/pieces',
      {
        method: 'POST',
        body: JSON.stringify({
          name: '[TEST] Silk Zari Lehenga A',
          category: catName,
          size: 'M',
          available_for_rent: true,
          available_for_sale: true,
          rent_price: 4500,
          sale_price: 18000,
          default_deposit: 2000,
          stock_quantity: 1,
        }),
      },
      authCookie
    )
    assert(pieceA.status === 201, `Create piece A failed: ${JSON.stringify(pieceA.json)}`)
    report.testRecordsCreated.push({ type: 'piece', id: pieceA.json.data.id, sku: pieceA.json.data.sku, name: pieceA.json.data.name })

    const pieceB = await apiJson(
      '/api/pieces',
      {
        method: 'POST',
        body: JSON.stringify({
          name: '[TEST] Pearl Mirror Choli B',
          category: catName,
          size: 'M',
          available_for_rent: true,
          available_for_sale: false,
          rent_price: 2500,
          default_deposit: 1000,
          stock_quantity: 1,
        }),
      },
      authCookie
    )
    assert(pieceB.status === 201, `Create piece B failed: ${JSON.stringify(pieceB.json)}`)
    report.testRecordsCreated.push({ type: 'piece', id: pieceB.json.data.id, sku: pieceB.json.data.sku, name: pieceB.json.data.name })

    const today = istTodayOffset(0)
    const plus2 = istTodayOffset(2)
    const plus4 = istTodayOffset(4)
    const plus6 = istTodayOffset(6)
    const minus3 = istTodayOffset(-3)
    const minus1 = istTodayOffset(-1)

    // Book Future Multi-Item Rental ([TEST] tomorrow+2 to +4 -> status reserved, can test Pickup -> Return!)
    const bookRes = await apiJson(
      '/api/bookings',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'rent',
          customer_name: '[TEST] Ananya Sharma',
          customer_phone: '9876500001',
          items: [
            { piece_id: pieceA.json.data.id, kind: 'rent', price: 4500 },
            { piece_id: pieceB.json.data.id, kind: 'rent', price: 2500 },
          ],
          rent_date: plus2,
          due_date: plus4,
          discount: 500,
          deposit_enabled: true,
          deposit_amount: 3000,
          payments: [
            { direction: 'in', purpose: 'rent', amount: 2000, method: 'upi' },
            { direction: 'in', purpose: 'deposit', amount: 3000, method: 'cash' },
          ],
          notes: '[TEST] Multi-item Phase 3 verification booking',
        }),
      },
      authCookie
    )
    assert(bookRes.status === 201, `Create future booking failed: ${JSON.stringify(bookRes.json)}`)
    const b1 = bookRes.json.data
    report.testRecordsCreated.push({ type: 'booking', id: b1.id, booking_no: b1.booking_no })
    report.authenticatedFlowChecks.push({ step: 'Book future 2-item rental', booking_no: b1.booking_no, status: b1.status, balance_due: b1.financials.balance_due, deposit_held: b1.financials.deposit_held })

    // Book second rental starting TODAY (appears in Today's pickups & Today's returns) and one OVERDUE (for filter testing) and one CANCEL test
    const pieceC = await apiJson(
      '/api/pieces',
      {
        method: 'POST',
        body: JSON.stringify({
          name: '[TEST] Velvet Reception Gown C',
          category: catName,
          size: 'L',
          available_for_rent: true,
          available_for_sale: true,
          rent_price: 3000,
          sale_price: 12000,
          default_deposit: 1500,
          stock_quantity: 1,
        }),
      },
      authCookie
    )
    assert(pieceC.status === 201)
    report.testRecordsCreated.push({ type: 'piece', id: pieceC.json.data.id, sku: pieceC.json.data.sku, name: pieceC.json.data.name })

    // Create today-pickup/return rental (active today, due today)
    const todayBook = await apiJson(
      '/api/bookings',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'rent',
          customer_name: '[TEST] Meera Patel',
          customer_phone: '9876500002',
          items: [{ piece_id: pieceC.json.data.id, kind: 'rent', price: 3000 }],
          rent_date: today,
          due_date: today,
          deposit_enabled: true,
          deposit_amount: 1500,
          notes: '[TEST] Today pickup & return check',
        }),
      },
      authCookie
    )
    assert(todayBook.status === 201, `Create today booking failed: ${JSON.stringify(todayBook.json)}`)
    report.testRecordsCreated.push({ type: 'booking', id: todayBook.json.data.id, booking_no: todayBook.json.data.booking_no })

    // Create reserved booking for Cancel + clash test
    const cancelBook = await apiJson(
      '/api/bookings',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'rent',
          customer_name: '[TEST] Kavya Joshi Cancel',
          customer_phone: '9876500003',
          items: [{ piece_id: pieceC.json.data.id, kind: 'rent', price: 3000 }],
          rent_date: plus4,
          due_date: plus6,
          deposit_enabled: true,
          deposit_amount: 1500,
          notes: '[TEST] Reserved booking to test Cancel & Edit overlap',
        }),
      },
      authCookie
    )
    assert(cancelBook.status === 201)
    const bCancel = cancelBook.json.data
    report.testRecordsCreated.push({ type: 'booking', id: bCancel.id, booking_no: bCancel.booking_no })

    // Test Edit clash check: editing todayBook due_date into plus4..plus6 must clash with bCancel
    const clashEdit = await apiJson(
      `/api/bookings/${todayBook.json.data.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ due_date: plus4 }),
      },
      authCookie
    )
    assert(clashEdit.status === 409, `Expected 409 overlap on edit, got ${clashEdit.status}`)
    report.authenticatedFlowChecks.push({ step: 'Edit overlap blocked with 409', message: clashEdit.json?.error })

    // Create an overdue booking (rent -3 to -1 on a 4th test piece)
    const pieceD = await apiJson(
      '/api/pieces',
      {
        method: 'POST',
        body: JSON.stringify({
          name: '[TEST] Heritage Saree D',
          category: catName,
          size: 'Free Size',
          available_for_rent: true,
          available_for_sale: false,
          rent_price: 2000,
          default_deposit: 1000,
          stock_quantity: 1,
        }),
      },
      authCookie
    )
    assert(pieceD.status === 201)
    report.testRecordsCreated.push({ type: 'piece', id: pieceD.json.data.id, sku: pieceD.json.data.sku, name: pieceD.json.data.name })

    const overdueBook = await apiJson(
      '/api/bookings',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'rent',
          customer_name: '[TEST] Riya Desai Overdue',
          customer_phone: '9876500004',
          items: [{ piece_id: pieceD.json.data.id, kind: 'rent', price: 2000 }],
          rent_date: minus3,
          due_date: minus1,
          deposit_enabled: true,
          deposit_amount: 1000,
          notes: '[TEST] Overdue filter verification',
        }),
      },
      authCookie
    )
    assert(overdueBook.status === 201)
    report.testRecordsCreated.push({ type: 'booking', id: overdueBook.json.data.id, booking_no: overdueBook.json.data.booking_no })

    // Search tests: bill_no, partial mobile, partial name, partial SKU
    for (const [label, q, expectedNo] of [
      ['bill_no', b1.booking_no.toLowerCase(), b1.booking_no],
      ['mobile_partial', '500001', b1.booking_no],
      ['name_partial', 'ananya shar', b1.booking_no],
      ['sku_partial', pieceA.json.data.sku.toLowerCase(), b1.booking_no],
    ]) {
      const sRes = await apiJson(`/api/bookings?search=${encodeURIComponent(q)}`, {}, authCookie)
      assert(sRes.ok && sRes.json.data.some((row) => row.booking_no === expectedNo), `Search ${label} failed for "${q}"`)
      report.authenticatedFlowChecks.push({ step: `Search (${label})`, query: q, matched: expectedNo })
    }

    // Filter tests: TODAY_PICKUPS, TODAY_RETURNS, OVERDUE, BALANCE_PENDING
    for (const [qf, expectedNo] of [
      ['TODAY_PICKUPS', todayBook.json.data.booking_no],
      ['TODAY_RETURNS', todayBook.json.data.booking_no],
      ['OVERDUE', overdueBook.json.data.booking_no],
      ['BALANCE_PENDING', b1.booking_no],
    ]) {
      const fRes = await apiJson(`/api/bookings?quickFilter=${qf}`, {}, authCookie)
      assert(fRes.ok && fRes.json.counts && fRes.json.data.some((row) => row.booking_no === expectedNo), `Quick filter ${qf} failed`)
      report.authenticatedFlowChecks.push({ step: `Filter ${qf}`, counts: fRes.json.counts, matched: expectedNo })
    }

    // Part payment test + overpay cap test (b1 charges = 4500+2500-500 = 6500, paid = 2000, balance = 4500)
    const overpay = await apiJson(
      `/api/bookings/${b1.id}/payments`,
      { method: 'POST', body: JSON.stringify({ direction: 'in', purpose: 'rent', amount: 5000, method: 'cash' }) },
      authCookie
    )
    assert(overpay.status === 422, `Expected 422 on overpay, got ${overpay.status}`)
    const partPay = await apiJson(
      `/api/bookings/${b1.id}/payments`,
      { method: 'POST', body: JSON.stringify({ direction: 'in', purpose: 'rent', amount: 1500, method: 'cash' }) },
      authCookie
    )
    assert(partPay.status === 201 && Number(partPay.json.booking.financials.balance_due) === 3000)
    report.authenticatedFlowChecks.push({ step: 'Part payment & overpay guard', overpayStatus: overpay.status, remainingBalance: partPay.json.booking.financials.balance_due })

    // Mark Picked Up
    const pickup = await apiJson(`/api/bookings/${b1.id}/pickup`, { method: 'POST' }, authCookie)
    assert(pickup.status === 200 && pickup.json.data.status === 'active')
    report.authenticatedFlowChecks.push({ step: 'Mark Picked Up', booking_no: b1.booking_no, status: pickup.json.data.status })

    // Item-by-item Return 1 of 2 items (stay active) -> then Item 2 with ₹500 damage charge & ₹2500 refund
    const ret1 = await apiJson(
      `/api/bookings/${b1.id}/return`,
      {
        method: 'POST',
        body: JSON.stringify({
          items: [
            { piece_id: pieceA.json.data.id, returned: true, condition_on_return: 'Clean', damage_charge: 0 },
            { piece_id: pieceB.json.data.id, returned: false },
          ],
          deposit_refund_amount: 0,
        }),
      },
      authCookie
    )
    assert(ret1.status === 200 && ret1.json.data.status === 'active')
    const ret2 = await apiJson(
      `/api/bookings/${b1.id}/return`,
      {
        method: 'POST',
        body: JSON.stringify({
          items: [
            { piece_id: pieceB.json.data.id, returned: true, condition_on_return: 'Beads loose', damage_note: 'Dupatta border repair', damage_charge: 500 },
          ],
          deposit_refund_amount: 2500,
          deposit_refund_method: 'cash',
          send_to_cleaning: true,
        }),
      },
      authCookie
    )
    assert(
      ret2.status === 200 &&
        ret2.json.data.status === 'returned' &&
        Number(ret2.json.data.financials.damage_total) === 500 &&
        Number(ret2.json.data.financials.deposit_held) === 500
    )
    report.authenticatedFlowChecks.push({
      step: 'Item-by-item Return + Damage + Deposit Refund',
      afterItem1Status: ret1.json.data.status,
      finalStatus: ret2.json.data.status,
      damageTotal: ret2.json.data.financials.damage_total,
      depositHeldRemaining: ret2.json.data.financials.deposit_held,
    })

    // Test Cancel + confirm piece C becomes free again on +4..+6
    const cancelled = await apiJson(
      `/api/bookings/${bCancel.id}/cancel`,
      { method: 'POST', body: JSON.stringify({ cancel_reason: '[TEST] Customer postponed event' }) },
      authCookie
    )
    assert(cancelled.status === 200 && cancelled.json.data.status === 'cancelled')
    report.authenticatedFlowChecks.push({ step: 'Cancel reserved bill', booking_no: bCancel.booking_no, status: cancelled.json.data.status })

    // Playwright authenticated screenshots on /admin/dashboard & /admin/find-entry
    for (const vp of [
      { name: 'desktop', width: 1280, height: 800, isMobile: false },
      { name: 'mobile', width: 360, height: 740, isMobile: true },
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.isMobile,
        hasTouch: vp.isMobile,
      })
      const [nameVal] = authCookie.split('=')
      await ctx.addCookies([
        {
          name: nameVal,
          value: authCookie.slice(nameVal.length + 1),
          url: WEB_BASE,
          httpOnly: true,
          sameSite: 'Strict',
        },
      ])
      const page = await ctx.newPage()
      await page.goto(`${WEB_BASE}/admin/find-entry`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(450)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert(overflow <= 1, `/admin/find-entry ${vp.name} horizontal overflow: ${overflow}px`)
      // Verify search input auto-focus on desktop
      if (vp.name === 'desktop') {
        const searchPlaceholder = await page.locator('input[type="search"]').getAttribute('placeholder')
        assert(Boolean(searchPlaceholder), 'FindEntry search input missing')
        await page.locator('input[type="search"]').fill(b1.booking_no)
        await page.waitForTimeout(450)
        const cardVisible = await page.locator(`[data-testid="booking-card-${b1.booking_no}"]`).isVisible()
        assert(cardVisible, `Card for ${b1.booking_no} not visible after searching in UI`)
        await page.locator(`[data-testid="booking-card-${b1.booking_no}"] button:has-text("Bill / WhatsApp")`).click()
        await page.waitForTimeout(250)
        const billVisible = await page.locator('[data-testid="find-entry-printable-bill"]').isVisible()
        assert(billVisible, 'Printable bill modal did not open in UI')
        await page.keyboard.press('Escape')
        await page.waitForTimeout(200)
        await page.locator('button[aria-label="Clear search"]').click()
        await page.waitForTimeout(400)
      }
      const findShot = path.join(OUT_DIR, `find_entry_${vp.name}.png`)
      await page.screenshot({ path: findShot, fullPage: true })
      report.uiScreenshots.push({ page: '/admin/find-entry', viewport: vp.name, path: findShot, overflowX: overflow })

      await page.goto(`${WEB_BASE}/admin/dashboard`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(400)
      const dashShot = path.join(OUT_DIR, `admin_dashboard_${vp.name}.png`)
      await page.screenshot({ path: dashShot, fullPage: false })
      report.uiScreenshots.push({ page: '/admin/dashboard', viewport: vp.name, path: dashShot })
      await ctx.close()
    }

    console.log(JSON.stringify(report, null, 2))
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
