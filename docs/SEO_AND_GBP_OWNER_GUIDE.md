# BJ Rental — Local SEO, Google Business Profile & Measurement Guide

This guide covers the external owner-controlled steps needed alongside the website's technical and local SEO implementation.

---

## 1. Verified Business NAP (Keep 100% Identical Everywhere)

Configure your shop details in `src/config/shop.js` (`SHOP_CONFIG` / `SITE_ORIGIN`), `public/robots.txt`, and Admin **Site Settings**, then use the exact same Name, Address, and Phone format across Google Business Profile, Instagram, directories, and printed material:

- **Business Name:** `BJ Rental`
- **Tagline:** `Wear Your Dream`
- **Location / Address:** `[YOUR_SHOWROOM_ADDRESS]`
- **Phone:** `[YOUR_PHONE_NUMBER]`
- **Instagram:** `[YOUR_INSTAGRAM_HANDLE]` (`https://instagram.com/[yourhandle]`)
- **Website:** `[YOUR_PRODUCTION_URL]` *(Update `VITE_SITE_ORIGIN` / `SITE_ORIGIN`, `src/config/shop.js`, and `public/robots.txt` for your domain.)*

---

## 2. Google Business Profile (GBP) Checklist

1. **Claim & Verify Ownership** at [business.google.com](https://business.google.com/) for `BJ Rental`.
2. **Categories:** Primary category `Bridal shop` / `Women's clothing store` (or `Formal wear store`), secondary `Clothing rental service`.
3. **Core Details:** Add verified Opening Hours, website URL, Instagram link, and services (Bridal Lehengas, Designer Cholis, Reception Gowns, Indo-Western Sarees — Rent & Buy).
4. **Authentic Photography:** Upload clean showroom exterior/interior photos and real outfit photos.
5. **Customer Reviews:** Invite customers to leave honest reviews on Google and on `/reviews`.

---

## 3. Google Search Console & GA4

1. **Google Search Console (GSC):** Verify your production domain property (via DNS TXT or `VITE_GSC_VERIFICATION`) and submit `https://<your-domain>/sitemap.xml`.
2. **Google Analytics 4 (GA4):** Set `VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX` in your build environment and redeploy. Events tracked automatically include `phone_click`, `whatsapp_click`, `directions_click`, `contact_submit`, `product_enquiry`, `collection_view`, and `mode_select`.
