import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

// Temporary in-process test owner credentials (never written to disk)
const tempEmail = `smoke-owner-${crypto.randomUUID()}@example.com`
const tempPassword = crypto.randomBytes(16).toString('hex')
const tempHash = await bcrypt.hash(tempPassword, 8)

process.env.OWNER_EMAIL = tempEmail
process.env.OWNER_PASSWORD_HASH = tempHash
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex')
}
if (!process.env.IMAGEKIT_URL_ENDPOINT) {
  process.env.IMAGEKIT_URL_ENDPOINT = 'https://ik.imagekit.io/smoketest'
}

const { default: app } = await import('../server/app.js')
const { closePool, query, withTransaction } = await import('../server/db.js')

const createdPieceIds = []
const createdBookingIds = []
const createdInvoiceIds = []
const createdCustomerIds = []
const createdCategoryIds = []
const createdHeroSlideIds = []
const createdEnquiryIds = []

const FORBIDDEN_PUBLIC_KEYS = new Set([
  'rent_price',
  'default_deposit',
  'purchase_price',
  'sku',
  'condition_notes',
  'operational_status',
  'deposit',
  'price',
])

function assertNoForbiddenPublicKeys(payload, contextPath = 'root') {
  if (Array.isArray(payload)) {
    payload.forEach((item, i) => assertNoForbiddenPublicKeys(item, `${contextPath}[${i}]`))
    return
  }
  if (payload && typeof payload === 'object') {
    for (const [key, val] of Object.entries(payload)) {
      assert.ok(
        !FORBIDDEN_PUBLIC_KEYS.has(key),
        `Forbidden internal key '${key}' leaked on public response at ${contextPath}`
      )
      assertNoForbiddenPublicKeys(val, `${contextPath}.${key}`)
    }
  }
}

function istDateOffset(days) {
  const istToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const [y, m, d] = istToday.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`
}

function extractAuthCookie(res) {
  const setCookie = res.headers.get('set-cookie')
  assert.ok(setCookie, 'Expected Set-Cookie header from login response')
  const cookiePair = setCookie.split(';')[0]
  assert.ok(cookiePair.startsWith('auth_token='), 'Expected auth_token cookie')
  return cookiePair
}

async function jsonFetch(baseUrl, pathName, options = {}) {
  const res = await fetch(`${baseUrl}${pathName}`, options)
  const text = await res.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  return { status: res.status, headers: res.headers, body }
}

const server = app.listen(0, '127.0.0.1')
await new Promise((resolve) => server.once('listening', resolve))
const { port } = server.address()
const baseUrl = `http://127.0.0.1:${port}`

// Snapshot shop_settings and site_settings before tests so we can restore them cleanly
const prevSettingsRes = await query(
  `SELECT late_fee_per_day, late_fee_grace_days, default_rental_days FROM shop_settings WHERE id = 1`
)
const prevSettings = prevSettingsRes.rows[0]

const prevSiteSettingsRes = await query(
  `SELECT shop_name, tagline, phone, whatsapp_number, email, address, city, opening_hours,
          maps_url, instagram_url, about_text, hero_fallback_headline, hero_fallback_subtext, show_rent_section
   FROM site_settings WHERE id = 1`
)
const prevSiteSettings = prevSiteSettingsRes.rows[0]

try {
  console.log(`Smoke test server listening on ${baseUrl}`)

  // 1. Unauthenticated requests rejected with 401
  const unauthPieces = await jsonFetch(baseUrl, '/api/pieces')
  assert.equal(unauthPieces.status, 401)
  const unauthStats = await jsonFetch(baseUrl, '/api/dashboard/stats')
  assert.equal(unauthStats.status, 401)
  const unauthCustomers = await jsonFetch(baseUrl, '/api/customers')
  assert.equal(unauthCustomers.status, 401)
  const unauthSlides = await jsonFetch(baseUrl, '/api/hero-slides')
  assert.equal(unauthSlides.status, 401)
  const unauthSiteSettings = await jsonFetch(baseUrl, '/api/site-settings')
  assert.equal(unauthSiteSettings.status, 401)
  const unauthEnquiries = await jsonFetch(baseUrl, '/api/enquiries')
  assert.equal(unauthEnquiries.status, 401)
  const unauthBulk = await jsonFetch(baseUrl, '/api/pieces/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: [crypto.randomUUID()], action: 'publish' }),
  })
  assert.equal(unauthBulk.status, 401)
  console.log('PASS: Unauthenticated admin requests rejected with 401')

  // 2. Login
  const badLogin = await jsonFetch(baseUrl, '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: tempEmail, password: 'wrong-password-attempt' }),
  })
  assert.equal(badLogin.status, 401)

  const loginRes = await jsonFetch(baseUrl, '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: tempEmail, password: tempPassword }),
  })
  assert.equal(loginRes.status, 200)
  const cookie = extractAuthCookie(loginRes)
  const authHeaders = { 'Content-Type': 'application/json', Cookie: cookie }
  console.log('PASS: Login & auth cookie')

  // 3. Piece creation with legacy shape + photo_url round-trip (saved as photo_key, returned as full URL)
  const ikEndpoint = process.env.IMAGEKIT_URL_ENDPOINT.replace(/\/+$/, '')
  const testCatName = `SmokeCat-${Date.now()}`
  const createPieceARes = await jsonFetch(baseUrl, '/api/pieces', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: `Smoke Piece A ${Date.now()}`,
      category: testCatName,
      size: 'M',
      rent_price: 2500,
      status: 'available',
      photo_url: `${ikEndpoint}/garment-photos/smoke-piece-a.webp?tr=w-200`,
    }),
  })
  assert.equal(createPieceARes.status, 201, `Create piece A failed: ${JSON.stringify(createPieceARes.body)}`)
  const pieceA = createPieceARes.body.data
  createdPieceIds.push(pieceA.id)
  createdCategoryIds.push(pieceA.category_id)
  assert.equal(pieceA.status, 'available')
  assert.equal(pieceA.photo_key, '/garment-photos/smoke-piece-a.webp')
  assert.equal(pieceA.photo_url, `${ikEndpoint}/garment-photos/smoke-piece-a.webp`)
  console.log('PASS: Legacy create piece + photo_key/photo_url round-trip')

  // 4. Legacy-shaped active booking + customer de-duplication by normalized phone
  const uniquePhoneSuffix = String(Math.floor(10000000 + Math.random() * 89999999))
  const normPhone = `98${uniquePhoneSuffix}`
  const todayStr = istDateOffset(0)
  const plus2Str = istDateOffset(2)

  const bookLegacyRes = await jsonFetch(baseUrl, '/api/bookings', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      kind: 'rent',
      piece_id: pieceA.id,
      customer_name: 'Smoke Legacy Customer',
      customer_phone: `+91 ${normPhone.slice(0, 5)}-${normPhone.slice(5)}`,
      customer_address: 'Test Lane, Sample City',
      rent_date: todayStr,
      due_date: plus2Str,
      deposit_enabled: true,
      deposit_amount: 1000,
    }),
  })
  assert.equal(bookLegacyRes.status, 201, `Legacy booking failed: ${JSON.stringify(bookLegacyRes.body)}`)
  const bookingLegacy = bookLegacyRes.body.data
  createdBookingIds.push(bookingLegacy.id)
  createdCustomerIds.push(bookingLegacy.customer_id)
  assert.equal(bookingLegacy.status, 'active')
  assert.match(bookingLegacy.booking_no, /^BK-/)
  assert.equal(bookingLegacy.items.length, 1)
  assert.equal(bookingLegacy.customer_phone, normPhone)
  console.log(`PASS: Legacy booking (${bookingLegacy.booking_no})`)

  // 5. Overlapping reservation on pieceA -> 409 naming conflicting dates
  const overlapRes = await jsonFetch(baseUrl, '/api/bookings', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      kind: 'rent',
      piece_id: pieceA.id,
      customer_name: 'Smoke Overlap Customer',
      customer_phone: `0${normPhone}`, // same normalized phone -> should deduplicate if allowed
      rent_date: istDateOffset(1),
      due_date: istDateOffset(4),
    }),
  })
  assert.equal(overlapRes.status, 409)
  assert.ok(overlapRes.body.error.includes(todayStr) || overlapRes.body.error.includes(plus2Str))
  console.log('PASS: Overlapping reservation rejected with 409 + conflicting dates')

  // 6. Adjacent non-overlapping reservations on pieceA succeed + customer deduplicated by phone
  const adjRes = await jsonFetch(baseUrl, '/api/bookings', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      kind: 'rent',
      piece_id: pieceA.id,
      customer_name: 'Duplicate Phone Same Customer',
      customer_phone: `0${normPhone}`,
      rent_date: istDateOffset(3),
      due_date: istDateOffset(5),
    }),
  })
  assert.equal(adjRes.status, 201, `Adjacent reservation failed: ${JSON.stringify(adjRes.body)}`)
  const adjBooking = adjRes.body.data
  createdBookingIds.push(adjBooking.id)
  assert.equal(adjBooking.status, 'reserved')
  assert.equal(adjBooking.customer_id, bookingLegacy.customer_id, 'Must deduplicate customer by phone')
  console.log('PASS: Adjacent non-overlapping reservation + customer de-duplication by phone')

  // 7. Cancelling active booking rejected (409); cancelling reserved booking succeeds & frees piece
  const cancelActiveRes = await jsonFetch(baseUrl, `/api/bookings/${bookingLegacy.id}/cancel`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ cancel_reason: 'Should fail' }),
  })
  assert.equal(cancelActiveRes.status, 409)

  const cancelReservedRes = await jsonFetch(baseUrl, `/api/bookings/${adjBooking.id}/cancel`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ cancel_reason: 'Customer changed date' }),
  })
  assert.equal(cancelReservedRes.status, 200)
  assert.equal(cancelReservedRes.body.data.status, 'cancelled')

  // Re-book the freed dates to verify cancellation freed the exclusion constraint
  const rebookFreedRes = await jsonFetch(baseUrl, '/api/bookings', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      kind: 'rent',
      piece_id: pieceA.id,
      customer_id: bookingLegacy.customer_id,
      items: [{ piece_id: pieceA.id }],
      rent_date: istDateOffset(3),
      due_date: istDateOffset(5),
    }),
  })
  assert.equal(rebookFreedRes.status, 201)
  createdBookingIds.push(rebookFreedRes.body.data.id)
  console.log('PASS: Cancel active rejected (409); cancel reserved frees piece')

  // 8. Two SIMULTANEOUS overlapping reservations for pieceB -> exactly one 201 and one 409
  const createPieceBRes = await jsonFetch(baseUrl, '/api/pieces', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: `Smoke Piece B ${Date.now()}`,
      category: testCatName,
      size: 'L',
      rent_price: 3000,
    }),
  })
  assert.equal(createPieceBRes.status, 201)
  const pieceB = createPieceBRes.body.data
  createdPieceIds.push(pieceB.id)

  const [race1, race2] = await Promise.all([
    jsonFetch(baseUrl, '/api/bookings', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        kind: 'rent',
        piece_id: pieceB.id,
        customer_name: 'Race 1',
        customer_phone: `91${uniquePhoneSuffix}`,
        rent_date: istDateOffset(10),
        due_date: istDateOffset(12),
      }),
    }),
    jsonFetch(baseUrl, '/api/bookings', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        kind: 'rent',
        piece_id: pieceB.id,
        customer_name: 'Race 2',
        customer_phone: `92${uniquePhoneSuffix}`,
        rent_date: istDateOffset(11),
        due_date: istDateOffset(13),
      }),
    }),
  ])
  const raceStatuses = [race1.status, race2.status].sort((a, b) => a - b)
  assert.deepEqual(raceStatuses, [201, 409], `Expected [201, 409], got ${JSON.stringify(raceStatuses)}`)
  const raceWinner = race1.status === 201 ? race1.body.data : race2.body.data
  createdBookingIds.push(raceWinner.id)
  createdCustomerIds.push(race1.status === 201 ? race1.body.data.customer_id : race2.body.data.customer_id)
  console.log('PASS: Two simultaneous overlapping reservations -> [201, 409]')

  // 9. Multi-piece booking where one piece conflicts saves nothing
  const createPieceCRes = await jsonFetch(baseUrl, '/api/pieces', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: `Smoke Piece C ${Date.now()}`,
      category: testCatName,
      size: 'XL',
      rent_price: 1500,
    }),
  })
  assert.equal(createPieceCRes.status, 201)
  const pieceC = createPieceCRes.body.data
  createdPieceIds.push(pieceC.id)

  const beforeMultiCountRes = await query(`SELECT COUNT(*)::int AS c FROM bookings`)
  const multiConflictRes = await jsonFetch(baseUrl, '/api/bookings', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      kind: 'rent',
      customer_id: bookingLegacy.customer_id,
      items: [{ piece_id: pieceC.id }, { piece_id: pieceB.id }], // pieceB conflicts on day 10..12
      rent_date: istDateOffset(10),
      due_date: istDateOffset(12),
    }),
  })
  assert.equal(multiConflictRes.status, 409)
  const afterMultiCountRes = await query(`SELECT COUNT(*)::int AS c FROM bookings`)
  assert.equal(afterMultiCountRes.rows[0].c, beforeMultiCountRes.rows[0].c, 'Atomic multi-piece rollback')
  const pieceCBookingItems = await query(`SELECT COUNT(*)::int AS c FROM booking_items WHERE piece_id = $1`, [pieceC.id])
  assert.equal(pieceCBookingItems.rows[0].c, 0, 'Non-conflicting pieceC must have 0 booking_items')
  console.log('PASS: Multi-piece booking with one conflict rolls back atomically')

  // 10. Settings + Pickup + Late Return (late fee computed) + Deposit refund ('out' payment) + Partial/Full payments + Invoice
  const putSettingsRes = await jsonFetch(baseUrl, '/api/settings', {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ late_fee_per_day: 200, late_fee_grace_days: 1, default_rental_days: 3 }),
  })
  assert.equal(putSettingsRes.status, 200)

  // Create a future reserved booking on pieceC, pick it up, then adjust its dates in DB/PATCH to 4 days overdue
  const futureReserveRes = await jsonFetch(baseUrl, '/api/bookings', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      kind: 'rent',
      customer_id: bookingLegacy.customer_id,
      items: [{ piece_id: pieceC.id }],
      rent_date: istDateOffset(20),
      due_date: istDateOffset(22),
      deposit_amount: 1000,
      payments: [{ direction: 'in', purpose: 'deposit', amount: 1000, method: 'upi' }],
    }),
  })
  assert.equal(futureReserveRes.status, 201)
  const futureBooking = futureReserveRes.body.data
  createdBookingIds.push(futureBooking.id)
  assert.equal(futureBooking.status, 'reserved')
  assert.equal(futureBooking.financials.deposit_held, 1000)
  assert.equal(futureBooking.financials.payment_status, 'unpaid')

  // Partial payment (500 of 1500) -> 'partial'
  const partPayRes = await jsonFetch(baseUrl, `/api/bookings/${futureBooking.id}/payments`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ direction: 'in', purpose: 'rent', amount: 500, method: 'cash' }),
  })
  assert.equal(partPayRes.status, 201)
  const afterPartRes = await jsonFetch(baseUrl, `/api/bookings/${futureBooking.id}`, { headers: authHeaders })
  assert.equal(afterPartRes.body.data.financials.payment_status, 'partial')

  // Full remaining rent payment (1000) -> 'paid'
  const fullPayRes = await jsonFetch(baseUrl, `/api/bookings/${futureBooking.id}/payments`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ direction: 'in', purpose: 'rent', amount: 1000, method: 'upi' }),
  })
  assert.equal(fullPayRes.status, 201)
  const afterFullRes = await jsonFetch(baseUrl, `/api/bookings/${futureBooking.id}`, { headers: authHeaders })
  assert.equal(afterFullRes.body.data.financials.payment_status, 'paid')

  // Pickup reserved booking -> active
  const pickupRes = await jsonFetch(baseUrl, `/api/bookings/${futureBooking.id}/pickup`, {
    method: 'POST',
    headers: authHeaders,
  })
  assert.equal(pickupRes.status, 200)
  assert.equal(pickupRes.body.data.status, 'active')

  // Move dates via PATCH to 4 days overdue (rent=-6, due=-4)
  const patchDatesRes = await jsonFetch(baseUrl, `/api/bookings/${futureBooking.id}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({ rent_date: istDateOffset(-6), due_date: istDateOffset(-4) }),
  })
  assert.equal(patchDatesRes.status, 200)
  assert.equal(patchDatesRes.body.data.financials.overdue_days, 4)

  // Return with late fee (4 - 1 grace = 3 * 200 = 600) + deposit refund 1000 'out'
  const lateReturnRes = await jsonFetch(baseUrl, `/api/bookings/${futureBooking.id}/return`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      deposit_refund_amount: 1000,
      deposit_refund_method: 'upi',
    }),
  })
  assert.equal(lateReturnRes.status, 200)
  assert.equal(lateReturnRes.body.data.status, 'returned')
  assert.equal(lateReturnRes.body.data.late_fee_charged, 600)
  assert.equal(lateReturnRes.body.data.financials.deposit_held, 0)

  const paymentsListRes = await jsonFetch(baseUrl, `/api/bookings/${futureBooking.id}/payments`, {
    headers: authHeaders,
  })
  assert.ok(
    paymentsListRes.body.data.some((p) => p.direction === 'out' && p.purpose === 'deposit' && p.amount === 1000)
  )
  console.log('PASS: Pickup, late return fee (600), deposit refund (out payment), partial & full payment_status')

  // 11. Invoice idempotency with server-side rental total_amount (subtotal=1500, late_fee=600, deposit_amount=1000, total=3100)
  const inv1Res = await jsonFetch(baseUrl, '/api/invoices', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ booking_id: futureBooking.id, total_amount: 1 }),
  })
  assert.equal(inv1Res.status, 201)
  createdInvoiceIds.push(inv1Res.body.data.id)
  assert.equal(inv1Res.body.data.kind, 'rent')
  assert.equal(inv1Res.body.data.subtotal, 1500)
  assert.equal(inv1Res.body.data.late_fee, 600)
  assert.equal(inv1Res.body.data.deposit_amount, 1000)
  assert.equal(inv1Res.body.data.total_amount, 3100)

  const inv2Res = await jsonFetch(baseUrl, '/api/invoices', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ booking_id: futureBooking.id }),
  })
  assert.equal(inv2Res.status, 200)
  assert.equal(inv2Res.body.data.id, inv1Res.body.data.id)
  assert.equal(inv2Res.body.data.invoice_number, inv1Res.body.data.invoice_number)
  console.log(`PASS: Invoice idempotency (${inv1Res.body.data.invoice_number}, total=3100)`)

  // 12. Archive & restore pieceC: archived piece must never show in /available
  const archiveRes = await jsonFetch(baseUrl, `/api/pieces/${pieceC.id}/archive`, {
    method: 'POST',
    headers: authHeaders,
  })
  assert.equal(archiveRes.status, 200)
  assert.ok(archiveRes.body.data.archived_at)

  const availNoRange = await jsonFetch(baseUrl, '/api/pieces/available', { headers: authHeaders })
  assert.ok(!availNoRange.body.data.some((p) => p.id === pieceC.id))

  const availWithRange = await jsonFetch(
    baseUrl,
    `/api/pieces/available?from=${istDateOffset(30)}&to=${istDateOffset(32)}`,
    { headers: authHeaders }
  )
  assert.ok(!availWithRange.body.data.some((p) => p.id === pieceC.id))

  const restoreRes = await jsonFetch(baseUrl, `/api/pieces/${pieceC.id}/restore`, {
    method: 'POST',
    headers: authHeaders,
  })
  assert.equal(restoreRes.status, 200)
  assert.equal(restoreRes.body.data.archived_at, null)
  console.log('PASS: Archived piece excluded from available & restored')

  // 13. Audit log verification
  const auditRes = await query(
    `SELECT action, entity, COUNT(*)::int AS c
     FROM audit_log
     WHERE entity_id = ANY($1::text[])
     GROUP BY action, entity`,
    [[...createdBookingIds, ...createdPieceIds, ...createdInvoiceIds, '1']]
  )
  assert.ok(auditRes.rows.length >= 6, `Expected audit_log entries, got ${JSON.stringify(auditRes.rows)}`)
  console.log('PASS: audit_log entries verified:', auditRes.rows.length, 'distinct action/entity groups')

  // 14. Dashboard stats (legacy + v2 + newEnquiries fields)
  const statsRes = await jsonFetch(baseUrl, '/api/dashboard/stats', { headers: authHeaders })
  assert.equal(statsRes.status, 200)
  const stats = statsRes.body.data
  for (const key of [
    'totalPieces',
    'availablePieces',
    'rentedPieces',
    'activeRentals',
    'overdueBookings',
    'overdueRentals',
    'upcomingPickups7d',
    'upcomingPickups',
    'returnsDueToday',
    'depositsHeld',
    'newEnquiries',
    'salesThisMonth',
    'salesAmountThisMonth',
  ]) {
    assert.equal(typeof stats[key], 'number', `Expected numeric ${key}`)
  }
  console.log('PASS: Dashboard stats:', stats)

  // 15. Public catalogue & CMS routes (no auth required + forbidden key checks)
  const pubSettings0 = await jsonFetch(baseUrl, '/api/public/settings')
  assert.equal(pubSettings0.status, 200)
  assert.ok(pubSettings0.headers.get('cache-control')?.includes('s-maxage=60'))
  assertNoForbiddenPublicKeys(pubSettings0.body, '/api/public/settings')

  const putSiteSettingsRes = await jsonFetch(baseUrl, '/api/site-settings', {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      tagline: 'Smoke Royal Groom Studio',
      show_rent_section: false,
    }),
  })
  assert.equal(putSiteSettingsRes.status, 200)
  assert.equal(putSiteSettingsRes.body.data.tagline, 'Smoke Royal Groom Studio')
  assert.equal(putSiteSettingsRes.body.data.show_rent_section, false)

  const pubSettings1 = await jsonFetch(baseUrl, '/api/public/settings')
  assert.equal(pubSettings1.status, 200)
  assert.equal(pubSettings1.body.data.tagline, 'Smoke Royal Groom Studio')
  assert.equal(pubSettings1.body.data.show_rent_section, false)
  assertNoForbiddenPublicKeys(pubSettings1.body, '/api/public/settings(after-update)')
  console.log('PASS: Public & admin site_settings round-trip')

  // 16. Publishing workflow, multi-photo sync trigger, slug stability, and is_sold_out visibility
  const draftNoPhotoRes = await jsonFetch(baseUrl, '/api/pieces', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: `Smoke Royal Safa ${Date.now()}`,
      category: testCatName,
      size: 'Free size',
      rent_price: 9500,
      default_deposit: 5000,
      listing_type: 'both',
      public_description: 'Handcrafted silk safa with pearl kalgi detail',
    }),
  })
  assert.equal(draftNoPhotoRes.status, 201)
  const pubPiece = draftNoPhotoRes.body.data
  createdPieceIds.push(pubPiece.id)
  assert.equal(pubPiece.is_published, false)
  assert.ok(pubPiece.slug && /^[a-z0-9-]+$/.test(pubPiece.slug))

  // Publishing without a photo must fail with 422
  const failPubRes = await jsonFetch(baseUrl, `/api/pieces/${pubPiece.id}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({ is_published: true }),
  })
  assert.equal(failPubRes.status, 422)

  // Add 2 photos via PUT /api/pieces/:id/photos -> cover photo_key trigger sync
  const putPhotosRes = await jsonFetch(baseUrl, `/api/pieces/${pubPiece.id}/photos`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      photos: [
        { photo_key: '/garment-photos/smoke-cat-1.webp', alt_text: 'Front view' },
        { photo_url: `${ikEndpoint}/garment-photos/smoke-cat-2.webp`, alt_text: 'Detail view' },
      ],
    }),
  })
  assert.equal(putPhotosRes.status, 200)
  assert.equal(putPhotosRes.body.data.photos.length, 2)
  assert.equal(putPhotosRes.body.data.photo_key, '/garment-photos/smoke-cat-1.webp')

  // Now publish & feature
  const publishOkRes = await jsonFetch(baseUrl, `/api/pieces/${pubPiece.id}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({ is_published: true, is_featured: true, is_sold_out: true }),
  })
  assert.equal(publishOkRes.status, 200)
  assert.equal(publishOkRes.body.data.is_published, true)
  assert.ok(publishOkRes.body.data.published_at)
  assert.equal(publishOkRes.body.data.is_sold_out, true)
  const originalSlug = publishOkRes.body.data.slug

  // Updating name after publish must NOT regenerate slug
  const renamePublishedRes = await jsonFetch(baseUrl, `/api/pieces/${pubPiece.id}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({ name: `Renamed Royal Safa ${Date.now()}` }),
  })
  assert.equal(renamePublishedRes.status, 200)
  assert.equal(renamePublishedRes.body.data.slug, originalSlug)

  // Clearing photos while published must fail with 422
  const clearPhotosFailRes = await jsonFetch(baseUrl, `/api/pieces/${pubPiece.id}/photos`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ photos: [] }),
  })
  assert.equal(clearPhotosFailRes.status, 422)

  // Verify visible publicly, including sold out flag, with zero leaked fields
  const pubListRes = await jsonFetch(baseUrl, `/api/public/products?listingType=sale&search=${encodeURIComponent('Renamed Royal Safa')}`)
  assert.equal(pubListRes.status, 200)
  assertNoForbiddenPublicKeys(pubListRes.body, '/api/public/products')
  const listedItem = pubListRes.body.data.find((p) => p.id === pubPiece.id)
  assert.ok(listedItem, 'Published sold-out piece should appear on /api/public/products')
  assert.equal(listedItem.is_sold_out, true)
  assert.equal(listedItem.photos.length, 2)

  const pubDetailRes = await jsonFetch(baseUrl, `/api/public/products/${originalSlug}`)
  assert.equal(pubDetailRes.status, 200)
  assertNoForbiddenPublicKeys(pubDetailRes.body, `/api/public/products/${originalSlug}`)
  assert.equal(pubDetailRes.body.data.slug, originalSlug)
  assert.equal(pubDetailRes.body.data.is_sold_out, true)

  const pubCatsRes = await jsonFetch(baseUrl, '/api/public/categories')
  assert.equal(pubCatsRes.status, 200)
  assertNoForbiddenPublicKeys(pubCatsRes.body, '/api/public/categories')
  assert.ok(pubCatsRes.body.data.some((c) => c.slug === pubPiece.category_slug && c.product_count >= 1))

  // Unpublish removes immediately from public views
  const unpubRes = await jsonFetch(baseUrl, `/api/pieces/${pubPiece.id}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({ is_published: false }),
  })
  assert.equal(unpubRes.status, 200)

  const pubDetailGoneRes = await jsonFetch(baseUrl, `/api/public/products/${originalSlug}`)
  assert.equal(pubDetailGoneRes.status, 404)

  // Re-publish for enquiry & home checks
  const repubRes = await jsonFetch(baseUrl, `/api/pieces/${pubPiece.id}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({ is_published: true }),
  })
  assert.equal(repubRes.status, 200)
  console.log('PASS: Publishing gate (422 no-photo), photo sync, slug stability, unpublish, sold-out & zero price/SKU leakage')

  // 17. Bulk publish mixed valid + invalid IDs
  const draftBulkOkRes = await jsonFetch(baseUrl, '/api/pieces', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: `Smoke Bulk Ready ${Date.now()}`,
      category: testCatName,
      size: 'L',
      rent_price: 3000,
      photo_key: '/garment-photos/smoke-bulk-ok.webp',
    }),
  })
  assert.equal(draftBulkOkRes.status, 201)
  const bulkReadyPiece = draftBulkOkRes.body.data
  createdPieceIds.push(bulkReadyPiece.id)

  const draftBulkNoPhotoRes = await jsonFetch(baseUrl, '/api/pieces', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: `Smoke Bulk NoPhoto ${Date.now()}`,
      category: testCatName,
      size: 'L',
      rent_price: 3000,
    }),
  })
  assert.equal(draftBulkNoPhotoRes.status, 201)
  const bulkNoPhotoPiece = draftBulkNoPhotoRes.body.data
  createdPieceIds.push(bulkNoPhotoPiece.id)

  const missingUuid = crypto.randomUUID()
  const bulkRes = await jsonFetch(baseUrl, '/api/pieces/bulk', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      ids: [bulkReadyPiece.id, bulkNoPhotoPiece.id, missingUuid],
      action: 'publish',
    }),
  })
  assert.equal(bulkRes.status, 200)
  assert.equal(bulkRes.body.data.summary.succeeded, 1)
  assert.equal(bulkRes.body.data.summary.failed, 2)
  assert.equal(bulkRes.body.data.results[0].ok, true)
  assert.equal(bulkRes.body.data.results[1].ok, false)
  assert.equal(bulkRes.body.data.results[1].status, 422)
  assert.equal(bulkRes.body.data.results[2].ok, false)
  assert.equal(bulkRes.body.data.results[2].status, 404)
  console.log('PASS: Bulk publish handles mixed valid/invalid/missing IDs via savepoints')

  // 18. Hero slides CRUD, reorder, and scheduling window filtering on /api/public/home
  const nowMs = Date.now()
  const activeSlideRes = await jsonFetch(baseUrl, '/api/hero-slides', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      image_key: '/garment-photos/hero-active.webp',
      headline: 'Active Wedding Collection',
      link_type: 'category',
      link_value: pubPiece.category_slug,
      is_active: true,
    }),
  })
  assert.equal(activeSlideRes.status, 201)
  createdHeroSlideIds.push(activeSlideRes.body.data.id)

  const futureSlideRes = await jsonFetch(baseUrl, '/api/hero-slides', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      image_key: '/garment-photos/hero-future.webp',
      headline: 'Future Collection',
      starts_at: new Date(nowMs + 86400_000).toISOString(),
      is_active: true,
    }),
  })
  assert.equal(futureSlideRes.status, 201)
  createdHeroSlideIds.push(futureSlideRes.body.data.id)

  const expiredSlideRes = await jsonFetch(baseUrl, '/api/hero-slides', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      image_key: '/garment-photos/hero-expired.webp',
      headline: 'Expired Collection',
      starts_at: new Date(nowMs - 2 * 86400_000).toISOString(),
      ends_at: new Date(nowMs - 86400_000).toISOString(),
      is_active: true,
    }),
  })
  assert.equal(expiredSlideRes.status, 201)
  createdHeroSlideIds.push(expiredSlideRes.body.data.id)

  const reorderRes = await jsonFetch(baseUrl, '/api/hero-slides/order', {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      ids: [expiredSlideRes.body.data.id, futureSlideRes.body.data.id, activeSlideRes.body.data.id],
    }),
  })
  assert.equal(reorderRes.status, 200)

  const pubHomeRes = await jsonFetch(baseUrl, '/api/public/home')
  assert.equal(pubHomeRes.status, 200)
  assertNoForbiddenPublicKeys(pubHomeRes.body, '/api/public/home')
  const slideHeadlines = pubHomeRes.body.data.heroSlides.map((s) => s.headline)
  assert.ok(slideHeadlines.includes('Active Wedding Collection'))
  assert.ok(!slideHeadlines.includes('Future Collection'))
  assert.ok(!slideHeadlines.includes('Expired Collection'))
  console.log('PASS: Hero slides scheduling (active included, future & expired excluded)')

  // 19. Public enquiries validation, honeypot, HTML stripping, admin tracking, and IP rate limit
  const funcIpHeaders = { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' }
  const badPhoneRes = await jsonFetch(baseUrl, '/api/public/enquiries', {
    method: 'POST',
    headers: funcIpHeaders,
    body: JSON.stringify({ name: 'Arjun Patel', phone: '12345', message: 'Call me' }),
  })
  assert.equal(badPhoneRes.status, 400)

  const honeypotPhone = `97${String(Math.floor(10000000 + Math.random() * 89999999))}`
  const honeypotRes = await jsonFetch(baseUrl, '/api/public/enquiries', {
    method: 'POST',
    headers: funcIpHeaders,
    body: JSON.stringify({
      name: 'Bot User',
      phone: honeypotPhone,
      message: 'Spam link',
      website: 'https://spam.example.com',
    }),
  })
  assert.equal(honeypotRes.status, 200)
  assert.equal(honeypotRes.body.ok, true)
  const hpDbCheck = await query(`SELECT id FROM enquiries WHERE phone = $1`, [honeypotPhone])
  assert.equal(hpDbCheck.rows.length, 0, 'Honeypot enquiry must not be written to DB')

  const enqPhone = `99${String(Math.floor(10000000 + Math.random() * 89999999))}`
  const validEnqRes = await jsonFetch(baseUrl, '/api/public/enquiries', {
    method: 'POST',
    headers: funcIpHeaders,
    body: JSON.stringify({
      name: '<b>Karan Jadeja</b>',
      phone: `+91 ${enqPhone}`,
      message: '<script>alert(1)</script>Interested in pearl safa and brooch set',
      piece_id: pubPiece.id,
      source: 'website',
    }),
  })
  assert.equal(validEnqRes.status, 201)
  assert.equal(validEnqRes.body.ok, true)

  const adminEnqListRes = await jsonFetch(baseUrl, `/api/enquiries?status=new&search=${enqPhone}`, {
    headers: authHeaders,
  })
  assert.equal(adminEnqListRes.status, 200)
  assert.equal(adminEnqListRes.body.data.length, 1)
  const savedEnq = adminEnqListRes.body.data[0]
  createdEnquiryIds.push(savedEnq.id)
  assert.equal(savedEnq.name, 'Karan Jadeja')
  assert.ok(!savedEnq.message.includes('<script>'))
  assert.equal(savedEnq.piece?.id, pubPiece.id)

  const patchEnqRes = await jsonFetch(baseUrl, `/api/enquiries/${savedEnq.id}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({ status: 'contacted', admin_note: 'Called groom for trial fitting' }),
  })
  assert.equal(patchEnqRes.status, 200)
  assert.equal(patchEnqRes.body.data.status, 'contacted')

  // Rate limit check (dedicated IP: 5 allowed per hour, 6th -> 429)
  const rlIpHeaders = { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.77' }
  for (let i = 1; i <= 5; i += 1) {
    const rlPhone = `98${String(Math.floor(10000000 + Math.random() * 89999999))}`
    const rlOk = await jsonFetch(baseUrl, '/api/public/enquiries', {
      method: 'POST',
      headers: rlIpHeaders,
      body: JSON.stringify({ name: `Rate Limit Test ${i}`, phone: rlPhone }),
    })
    assert.equal(rlOk.status, 201, `Enquiry #${i} should succeed before limit`)
    const rowRes = await query(`SELECT id FROM enquiries WHERE phone = $1`, [rlPhone])
    if (rowRes.rows[0]) createdEnquiryIds.push(rowRes.rows[0].id)
  }
  const rlBlocked = await jsonFetch(baseUrl, '/api/public/enquiries', {
    method: 'POST',
    headers: rlIpHeaders,
    body: JSON.stringify({ name: 'Sixth Enquiry', phone: '9876543210' }),
  })
  assert.equal(rlBlocked.status, 429, '6th enquiry in 1 hour from same IP must return 429')
  console.log('PASS: Enquiries validation, honeypot, HTML stripping, admin update & hourly 429 rate limit')

  console.log('ALL SMOKE TESTS PASSED')
} finally {
  // Clean up test rows & restore settings
  try {
    await withTransaction(async (client) => {
      if (prevSettings) {
        await client.query(
          `UPDATE shop_settings
           SET late_fee_per_day = $1, late_fee_grace_days = $2, default_rental_days = $3
           WHERE id = 1`,
          [prevSettings.late_fee_per_day, prevSettings.late_fee_grace_days, prevSettings.default_rental_days]
        )
      }
      if (prevSiteSettings) {
        await client.query(
          `UPDATE site_settings
           SET shop_name = $1, tagline = $2, phone = $3, whatsapp_number = $4, email = $5,
               address = $6, city = $7, opening_hours = $8, maps_url = $9, instagram_url = $10,
               about_text = $11, hero_fallback_headline = $12, hero_fallback_subtext = $13, show_rent_section = $14
           WHERE id = 1`,
          [
            prevSiteSettings.shop_name,
            prevSiteSettings.tagline,
            prevSiteSettings.phone,
            prevSiteSettings.whatsapp_number,
            prevSiteSettings.email,
            prevSiteSettings.address,
            prevSiteSettings.city,
            prevSiteSettings.opening_hours,
            prevSiteSettings.maps_url,
            prevSiteSettings.instagram_url,
            prevSiteSettings.about_text,
            prevSiteSettings.hero_fallback_headline,
            prevSiteSettings.hero_fallback_subtext,
            prevSiteSettings.show_rent_section,
          ]
        )
      }
      if (createdEnquiryIds.length > 0) {
        await client.query(`DELETE FROM enquiries WHERE id = ANY($1::uuid[])`, [createdEnquiryIds])
      }
      if (createdHeroSlideIds.length > 0) {
        await client.query(`DELETE FROM hero_slides WHERE id = ANY($1::uuid[])`, [createdHeroSlideIds])
      }
      if (createdInvoiceIds.length > 0) {
        await client.query(`DELETE FROM invoices WHERE id = ANY($1::uuid[])`, [createdInvoiceIds])
      }
      if (createdBookingIds.length > 0) {
        await client.query(`DELETE FROM payments WHERE booking_id = ANY($1::uuid[])`, [createdBookingIds])
        await client.query(`DELETE FROM booking_items WHERE booking_id = ANY($1::uuid[])`, [createdBookingIds])
        await client.query(`DELETE FROM bookings WHERE id = ANY($1::uuid[])`, [createdBookingIds])
      }
      if (createdPieceIds.length > 0) {
        await client.query(`DELETE FROM piece_photos WHERE piece_id = ANY($1::uuid[])`, [createdPieceIds])
        await client.query(`DELETE FROM pieces WHERE id = ANY($1::uuid[])`, [createdPieceIds])
      }
      if (createdCustomerIds.length > 0) {
        await client.query(
          `DELETE FROM customers c
           WHERE c.id = ANY($1::uuid[])
             AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = c.id)`,
          [createdCustomerIds]
        )
      }
      if (createdCategoryIds.length > 0) {
        await client.query(
          `DELETE FROM categories cat
           WHERE cat.id = ANY($1::uuid[])
             AND NOT EXISTS (SELECT 1 FROM pieces p WHERE p.category_id = cat.id)`,
          [createdCategoryIds]
        )
      }
      await client.query(
        `DELETE FROM audit_log WHERE entity_id = ANY($1::text[])`,
        [[...createdBookingIds, ...createdPieceIds, ...createdInvoiceIds, ...createdCustomerIds, ...createdHeroSlideIds, ...createdEnquiryIds]]
      )
      const remInv = await client.query(`SELECT COUNT(*)::int AS c FROM invoices`)
      if (remInv.rows[0].c === 0) {
        await client.query(`SELECT setval('invoice_number_seq', 1, false)`)
      }
    })
    console.log(
      `CLEANUP: Deleted ${createdInvoiceIds.length} invoice(s), ${createdBookingIds.length} booking(s), ${createdPieceIds.length} piece(s), ${createdHeroSlideIds.length} hero slide(s), ${createdEnquiryIds.length} enquiry(s)`
    )
  } catch (cleanupErr) {
    console.error('CLEANUP ERROR:', cleanupErr)
    process.exitCode = 1
  }

  await new Promise((resolve) => {
    server.close(resolve)
    server.closeAllConnections?.()
  })
  await closePool()
}
