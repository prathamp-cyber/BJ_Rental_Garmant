# BJ Rental — Wear Your Dream

Boutique storefront showcase and owner management portal for **BJ Rental** (`Wear Your Dream` — curated bridal lehengas, designer cholis, reception gowns, and Indo-Western sarees), bookings, rentals, online UPI verification, and PDF invoices.

## Architecture

```text
React + Vite + Tailwind (SPA: public storefront on /, owner portal on /admin/*)
        │  fetch('/api/*', { credentials: 'include' })
        ▼
Express API (server/app.js -> server/dev.js locally | api/[...path].js on Vercel)
        │  @neondatabase/serverless Pool (WebSockets, transactions with SELECT ... FOR UPDATE)
        ▼
Neon PostgreSQL (pieces, categories, piece_photos, hero_slides, site_settings, bookings, online_orders, invoices)

Garment Photos: Browser (canvas downscale <= 1600px) -> POST /api/uploads/sign -> Direct upload to ImageKit
```

## Shop Details Config

All client storefront defaults and placeholders live in [`src/config/shop.js`](src/config/shop.js) (`SHOP_CONFIG` and `SITE_ORIGIN`). Mock showcase categories and sample products live in [`src/config/mockShowcase.js`](src/config/mockShowcase.js) and render when the database is empty or unconfigured; live database records always take priority. Live overrides can also be updated inside the admin portal under **Website -> Site Settings**.

## Environment Variables

Copy `.env.example` to `.env.local` (for local development) or configure in Vercel Project Settings.

| Variable | Required | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | Yes | Neon pooled PostgreSQL connection string (`-pooler` hostname) |
| `DATABASE_URL_UNPOOLED` | Setup / Migrations | Neon direct PostgreSQL connection string for `npm run db:setup` / `npm run db:migrate` |
| `OWNER_EMAIL` | Yes | Owner login email address |
| `OWNER_PASSWORD_HASH` | Yes | Bcrypt hash of the owner password (`npm run hash-password`) |
| `JWT_SECRET` | Yes | Random secret string, at least 32 characters |
| `OWNER_TOTP_SECRET` | Optional | Base32 TOTP secret if MFA is enabled for owner login |
| `SITE_ORIGIN` | Recommended | Canonical production URL (e.g. `https://your-domain.example`) |
| `VITE_SITE_ORIGIN` | Build-time | Canonical URL embedded into static meta tags during `npm run build` |
| `ALLOWED_ORIGINS` | Optional | Comma-separated trusted CORS/CSRF origins (defaults to `SITE_ORIGIN`) |
| `IMAGEKIT_PUBLIC_KEY` | Optional | ImageKit public API key (sent to browser for signed uploads) |
| `IMAGEKIT_PRIVATE_KEY` | Optional | ImageKit private API key (server-only, used to sign upload requests) |
| `IMAGEKIT_URL_ENDPOINT` | Optional | ImageKit URL endpoint (e.g. `https://ik.imagekit.io/<your_id>`) |

> Photos are optional end to end. If ImageKit variables are not set, creating and editing garment pieces without photos still works; uploading a photo will display a friendly configuration error.

## ImageKit Setup

1. Create a new ImageKit account and open **Developer Options -> API Keys**.
2. Copy your **Public Key**, **Private Key**, and **URL Endpoint** into `.env.local` as `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, and `IMAGEKIT_URL_ENDPOINT`.
3. Uploaded garment photos are resized in the browser (max 1600 px, WebP with JPEG fallback) and uploaded directly to ImageKit's `/garment-photos` folder.

## Generate `OWNER_PASSWORD_HASH`

Run the helper script with your chosen password (at least 12 characters):

```bash
npm run hash-password -- "your-strong-passphrase"
```

Copy the resulting `$2b$...` hash into `OWNER_PASSWORD_HASH` in `.env.local` (or Vercel Environment Variables).

## Fresh Database Setup

To initialize an empty Neon PostgreSQL database using `DATABASE_URL_UNPOOLED` (or `DATABASE_URL` fallback):

```bash
npm run db:setup
```

For subsequent incremental schema migrations on an already-initialized database, use `npm run db:migrate`.

## Run Locally

> **Dev Ports:** Express backend runs on **`http://localhost:3001`** (`npm run dev:server`) and Vite frontend runs on **`http://localhost:3000`** (`npm run dev`). Always open the app at `http://localhost:3000`.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env.local` from `.env.example` and initialize the database (`npm run db:setup`).
3. Start the Express API server:
   ```bash
   npm run dev:server
   ```
4. In a second terminal, start the Vite frontend:
   ```bash
   npm run dev
   ```
5. Verify production build:
   ```bash
   npm run build
   ```
