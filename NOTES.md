# Project Notes — BJ Rental (`Wear Your Dream`)

## Stack (Confirmed from Codebase)
- **Frontend:** React `18.3.1`, Vite `5.4.1`, Tailwind CSS `3.4.10`, React Router DOM `6.26.1`, `react-helmet-async`, `lucide-react`, `jspdf` (`package.json`).
- **Backend:** Express `5.3.0` (`server/app.js`, local dev runner `server/dev.js`, Vercel serverless catch-all `api/[...path].js` + `api/sitemap.js`), `helmet`, `cookie-parser`, `bcryptjs`, `jsonwebtoken`, `zod`, `express-rate-limit`.
- **Database:** Neon Postgres (`@neondatabase/serverless`, `ws`, `neon.ts`).
- **Media Storage:** ImageKit (`@imagekit/nodejs`; direct browser uploads to `https://upload.imagekit.io`, image delivery from `https://ik.imagekit.io`).

---

## Folder Structure
- `api/` — Vercel serverless entrypoints (`[...path].js`, `sitemap.js`)
- `config/` — Shared JSON metadata (`catalogue.json`, `localLandingSlugs.json`)
- `db/` — Full fresh schema (`schema.sql`) and incremental SQL migrations (`migrations/002_*.sql`–`014_*.sql`)
- `docs/` — SEO & Google Business Profile guide (`SEO_AND_GBP_OWNER_GUIDE.md`)
- `public/` — Static icons, `site.webmanifest`, `robots.txt`, `hero/`, `images/categories/`
- `scripts/` — CLI scripts (`setup-db.js`, `migrate.js`, `prerender-seo.mjs`, `build-brand-assets.js`, `hash-password.js`, `mobile-audit.js`, `smoke-test.js`, catalogue utilities)
- `server/` — Express API (`app.js`, `config.js`, `db.js`, `dev.js`, `env.js`), `middleware/` (`auth.js`, `security.js`, `errorHandler.js`), `routes/` (15 route files), `utils/`
- `src/` — React SPA (`App.jsx`, `main.jsx`), `config/` (`shop.js`, `heroSlides.js`, `imageGuidelines.js`, `localLandingPages.js`), `lib/`, `components/` (`admin/`, `bookings/`, `inventory/`, `public/`, `ui/`), `pages/` (`LoginPage`, `DashboardPage`, `Inventory*`, `Bookings*`, `Website*`, and `public/*`)

---

## Database Schema (`db/schema.sql` + `012`–`014`)
- **Sequences:** `piece_sku_seq`, `booking_no_seq`, `invoice_number_seq`, `online_order_no_seq`
- **Tables (17) + View (1):**
  1. `shop_settings` (`id=1`): `late_fee_per_day`, `late_fee_grace_days`, `default_rental_days`
  2. `site_settings` (`id=1`): storefront details (`shop_name`, `tagline`, `phone`, `whatsapp_number`, `email`, `address`, `city`, `opening_hours`, `maps_url`, `instagram_url`, `about_text`), hero fallback copy, `payment_qr_key`, `payment_instructions`, `show_rent_section`, `show_prices_publicly`
  3. `categories`: `id`, `name`, `slug`, `image_key`, `is_active`, `sort_order`
  4. `pieces`: `id`, `sku` (`BJ-XXXX` after rebrand; was `PD-XXXX`), `slug`, `name`, `category_id`, `size`, `available_sizes`, `size_availability` (JSONB), `color`, `description`, `rent_price`, `sale_price`, `sale_discount`, `default_deposit`, `purchase_price`, `stock_quantity`, `photo_key`, `operational_status` (`active|in_cleaning|maintenance`), `available_for_rent`, `available_for_sale`, `listing_type`, `is_published`, `is_featured`, `is_sold_out`, `archived_at`
  5. `piece_photos`: multi-image gallery (`piece_id`, `photo_key`, `alt_text`, `sort_order`), trigger syncs cover to `pieces.photo_key`
  6. `hero_slides`: `image_key`, `mobile_image_key`, `headline`, `subheadline`, `cta_label`, `link_type`, `link_value`, `placement` (`homepage`, `collections`, etc.), `sort_order`, `is_active`, `starts_at`, `ends_at`
  7. `customers`: `id`, `full_name`, `phone` (unique while `archived_at IS NULL`), `alt_phone`, `address`, `city`, `id_proof_type`, `id_proof_last4`, `notes`, `archived_at`
  8. `bookings`: `id`, `booking_no` (`BK-XXXX`), `customer_id`, `kind` (`rent|sale`), `status` (`reserved|active|returned|completed|cancelled`), `rent_date`, `due_date`, `event_date`, `picked_up_at`, `returned_at`, `cancelled_at`, `discount`, `deposit_amount`, `late_fee_per_day`, `late_fee_charged`, `notes`
  9. `booking_items`: `id`, `booking_id`, `piece_id`, `rent_price` (holds sale price when `kind='sale'`), `status` (`reserved|picked_up|returned|sold|cancelled`), `rent_date`, `due_date`, generated `period` (`DATERANGE` GIST index on open rentals), `condition_on_return`, `damage_note`, `damage_charge`
  10. `payments`: append-only ledger (`booking_id`, `direction` `in|out`, `purpose` `rent|deposit|late_fee|damage|other`, `amount`, `method`, `paid_at`, `reference`, `note`)
  11. `invoices`: `id`, `booking_id` (unique), `invoice_number`, `subtotal`, `discount`, `late_fee`, `damage_charge`, `deposit_amount`, `total_amount`, `lines` (JSONB)
  12. `online_orders`: `id`, `order_no` (`ORD-YYYY-XXXX`), `piece_id`, piece snapshot, `selected_size`, `quantity`, `unit_price`, `total_amount`, customer fields, `upi_reference_id`, `payment_screenshot_key`, `payment_status` (`pending_verification|verified|rejected`), `idempotency_key`
  13. `enquiries`: `name`, `phone`, `message`, `piece_id`, `source` (`website|callback_request`), `intent`, `status` (`new|contacted|closed`), `admin_note`
  14. `reviews`: `customer_name`, `rating`, `review_text`, `contact_info`, `status` (`pending|approved|rejected`), `admin_note`, `moderated_at`
  15. `audit_log`: `actor`, `action`, `entity`, `entity_id`, `details` (JSONB)
  16. `rate_limits`: persistent rate-limit buckets (`key`, `window_start`, `count`)
  17. `schema_migrations`: applied migration version ledger
  - **View `booking_financials`:** aggregates `rent_total`, `damage_total`, `charges_total`, `paid_in_charges`, `balance_due`, and `deposit_held` per booking.

---

## API Routes
- **Health & SEO:** `GET /api/ping`, `GET /api/health`, `GET /sitemap.xml`
- **Auth (`/api/auth`):** `POST /login`, `POST /logout`, `GET /me`
- **Public (`/api/public`):** `GET /settings`, `GET /categories`, `GET /collections-banners`, `GET /page-banners`, `GET /home`, `GET /products`, `GET /products/:slug`, `POST /enquiries`, `GET /reviews`, `POST /reviews`, `POST /upload-proof/sign`, `POST /orders`
- **Protected Admin Routes (`requireAuth` JWT cookie):**
  - `/api/dashboard`: `GET /stats`
  - `/api/pieces`: `GET /`, `GET /categories`, `GET /available`, `POST /bulk`, `GET /:id/availability`, `GET /:id`, `POST /`, `PUT /:id/photos`, `PATCH /:id`, `DELETE /:id`, `POST /:id/archive`, `POST /:id/restore`
  - `/api/bookings`: `GET /`, `GET /overdue`, `GET /by-piece/:pieceId`, `GET /:id/payments`, `POST /:id/payments`, `GET /:id`, `POST /`, `POST /:id/pickup`, `POST /:id/return`, `POST /:id/cancel`, `PATCH /:id`
  - `/api/orders`: `GET /count/pending`, `GET /`, `PATCH /:id`
  - `/api/customers`: `GET /`, `GET /lookup`, `GET /:id`, `POST /`, `PATCH /:id`, `POST /:id/archive`
  - `/api/categories`: `GET /`, `POST /`, `PUT /order`, `PATCH /:id`
  - `/api/invoices`: `GET /by-booking/:bookingId`, `GET /:bookingId`, `POST /`
  - `/api/settings`: `GET /`, `PUT /`
  - `/api/site-settings`: `GET /`, `PUT /`
  - `/api/hero-slides`: `GET /`, `POST /`, `PUT /order`, `PATCH /:id`, `DELETE /:id`
  - `/api/enquiries`: `GET /count/new`, `GET /`, `PATCH /:id`
  - `/api/reviews`: `GET /count/pending`, `GET /`, `PATCH /:id`, `DELETE /:id`
  - `/api/uploads`: `POST /sign`, `POST /cleanup`

---

## Core Operational Flows

### 1. Creating a Sale or Rental Entry
- **Admin path (`/admin/bookings/new?kind=sale|rent`, `BookingsNewPage.jsx` + `BookingForm.jsx`):**
  1. Loads `GET /api/pieces?mode=sale&status=available&pageSize=100` (for sales), `GET /api/settings` (`default_rental_days`), and `GET /api/pieces/available?from=YYYY-MM-DD&to=YYYY-MM-DD` (re-fetched whenever rental dates change).
  2. Typing 4+ digits in Customer Phone triggers debounced `GET /api/customers?search=<digits>&pageSize=5` to attach an existing `customer_id`; otherwise inline customer fields are sent and backend normalizes phone to 10 digits and upserts via `upsertActiveCustomerByPhone`.
  3. Form submits `POST /api/bookings`. In a DB transaction (`server/routes/bookings.js`), the server locks `pieces` (`ORDER BY id ASC FOR UPDATE`), confirms each piece is unarchived, operationally `active`, not sold out, and has a price `> 0`:
     - **Sale (`kind='sale'`):** Verifies open rental count (`status IN ('reserved', 'picked_up')`) `< stock_quantity`. Creates `bookings` row with `status='completed'` (`rent_date = due_date = today IST` if omitted), creates `booking_items` with `status='sold'`, decrements `pieces.stock_quantity` (updating `is_sold_out`), inserts optional initial `payments` rows, and logs to `audit_log`.
     - **Rental (`kind='rent'`):** Checks stock-aware date overlap via `assertRentalCapacity` against open `booking_items` (`period && daterange(rent_date, due_date, '[]')`). If `rent_date <= today (IST)`, sets `bookings.status='active'`, `picked_up_at=now()`, and item `status='picked_up'`; otherwise `reserved`. Snapshots `shop_settings.late_fee_per_day` and calculates `deposit_amount`. Does not decrement `pieces.stock_quantity`.
  4. On success, UI redirects to `/admin/bookings/:id`.
- **Public Online QR Purchase (`BuyNowModal.jsx` -> `POST /api/public/orders`):**
  - Stores order in `online_orders` (`ORD-YYYY-XXXX`, `payment_status='pending_verification'`), validates size availability & QR configuration (`site_settings.payment_qr_key`), and decrements `pieces.stock_quantity`. Owner verifies or rejects payment on `/admin/bookings?tab=online_orders` (`PATCH /api/orders/:id`; rejecting restores `stock_quantity`).
  - **Does not exist:** Public online rental checkout does not exist; online customers can only request/enquire for rentals, and rental bookings are created in the admin panel.

### 2. Finding a Sale or Rental Entry Later
- **Sales & Rentals List (`/admin/bookings`, `BookingsListPage.jsx` -> `GET /api/bookings`):** Search by `booking_no` (`BK-XXXX`), customer `full_name`, or `phone` (`ILIKE`), and filter by `kind` (`ALL|rent|sale`), `status` (`ALL|RESERVED|ACTIVE|OVERDUE|RETURNED|COMPLETED|CANCELLED`), `period=this_month`, or `deposit=held`.
- **Overdue Rentals:** Dashboard (`/admin/dashboard`) fetches `GET /api/bookings/overdue` or links to `/admin/bookings?kind=rent&status=OVERDUE`.
- **By Garment:** Garment detail page (`/admin/inventory/:id`) loads transaction history via `GET /api/bookings/by-piece/:pieceId`.
- **Detail & Invoice:** `/admin/bookings/:id` (`BookingsDetailPage.jsx`) fetches `GET /api/bookings/:id` and `GET /api/invoices/by-booking/:bookingId`; owner can generate an invoice (`POST /api/invoices`) and download a client-side PDF (`src/lib/generateInvoicePdf.js`).
- **Online QR Orders:** `/admin/bookings?tab=online_orders` (`OnlineOrdersPanel.jsx` -> `GET /api/orders`) searches by `order_no`, customer name, phone, UPI ref, or piece name.
- **Does not exist:** There is **no standalone Customers directory page** in the frontend admin UI (`/api/customers` exists on the backend and is only queried inline inside `BookingForm.jsx`). *(Admin UI routes are mounted under `/admin/*`.)*

### 3. Marking a Pickup, Return, or Cancellation (`BookingsDetailPage.jsx`)
- **Pickup (`kind='rent'`, `status='reserved'`):** Clicking "Mark Picked Up" calls `POST /api/bookings/:id/pickup`, setting `bookings.status='active'`, `picked_up_at=now()`, and `booking_items.status='picked_up'`.
- **Return (`kind='rent'`, `status='active'`):** "Record Return" collects per-item `condition_on_return`, `damage_note`, `damage_charge`, `late_fee_override` (default computed in IST as `max(0, overdue_days - late_fee_grace_days) * late_fee_per_day`), `deposit_refund_amount`, `deposit_refund_method`, and `send_to_cleaning`, submitting `POST /api/bookings/:id/return`. Server sets `bookings.status='returned'`, `returned_at=now()`, `late_fee_charged`, sets `booking_items.status='returned'`, optionally sets `pieces.operational_status='in_cleaning'`, records an outbound `'deposit'` row in `payments` if refund `> 0`, and writes `audit_log`.
- **Cancellation:** Returns do **not** apply to sales (`POST /api/bookings/:id/return` returns `400`). Instead, `POST /api/bookings/:id/cancel` cancels `completed` sales (setting `status='cancelled'` and incrementing `pieces.stock_quantity + 1` with `is_sold_out = false`) or `reserved` rentals.
