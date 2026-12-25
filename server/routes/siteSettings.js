import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import { extractPhotoKey, formatSiteSettings } from '../utils/serializers.js'

const router = Router()

function isValidHttpUrlOrEmpty(val) {
  if (val === '') return true
  try {
    const parsed = new URL(val)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const optionalUrlOrEmpty = z
  .string()
  .trim()
  .max(500)
  .refine(isValidHttpUrlOrEmpty, { message: 'Must be a valid http:// or https:// URL' })

const optionalEmailOrEmpty = z
  .string()
  .trim()
  .max(200)
  .refine((val) => val === '' || z.string().email().safeParse(val).success, {
    message: 'Invalid email address',
  })

const updateSiteSettingsSchema = z
  .object({
    shop_name: z.string().trim().min(1).max(120).optional(),
    tagline: z.string().trim().max(250).optional(),
    phone: z.string().trim().max(30).optional(),
    whatsapp_number: z.string().trim().max(30).optional(),
    email: optionalEmailOrEmpty.optional(),
    address: z.string().trim().max(500).optional(),
    city: z.string().trim().max(120).optional(),
    opening_hours: z.string().trim().max(200).optional(),
    maps_url: optionalUrlOrEmpty.optional(),
    instagram_url: optionalUrlOrEmpty.optional(),
    about_text: z.string().trim().max(3000).optional(),
    hero_fallback_headline: z.string().trim().max(200).optional(),
    hero_fallback_subtext: z.string().trim().max(400).optional(),
    show_rent_section: z.boolean().optional(),
    show_prices_publicly: z.boolean().optional(),
    payment_qr_key: z.string().trim().max(500).nullable().optional(),
    payment_qr_url: z.string().trim().max(500).nullable().optional(),
    payment_instructions: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update',
  })

const SELECT_SITE_SETTINGS_SQL = `
  SELECT id, shop_name, tagline, phone, whatsapp_number, email, address, city,
         opening_hours, maps_url, instagram_url, about_text,
         hero_fallback_headline, hero_fallback_subtext, show_rent_section,
         show_prices_publicly, payment_qr_key, payment_instructions, created_at, updated_at
  FROM site_settings
  WHERE id = 1
`

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    let result = await query(SELECT_SITE_SETTINGS_SQL)
    if (result.rows.length === 0) {
      await query(`INSERT INTO site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`)
      result = await query(SELECT_SITE_SETTINGS_SQL)
    }
    return res.status(200).json({ data: formatSiteSettings(result.rows[0]) })
  })
)

router.put(
  '/',
  asyncHandler(async (req, res) => {
    const payload = updateSiteSettingsSchema.parse(req.body)

    const updated = await withTransaction(async (client) => {
      await client.query(`INSERT INTO site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`)
      await client.query(`SELECT id FROM site_settings WHERE id = 1 FOR UPDATE`)

      const dbPayload = { ...payload }
      if (dbPayload.payment_qr_url !== undefined || dbPayload.payment_qr_key !== undefined) {
        const rawQr = dbPayload.payment_qr_key ?? dbPayload.payment_qr_url
        delete dbPayload.payment_qr_url
        if (!rawQr) {
          dbPayload.payment_qr_key = null
        } else {
          const extracted = extractPhotoKey(rawQr)
          dbPayload.payment_qr_key = extracted.photo_key || (String(rawQr).startsWith('/') ? rawQr : null)
        }
      }
      if (dbPayload.payment_instructions === null) {
        dbPayload.payment_instructions = ''
      }

      const params = []
      const setClauses = []
      for (const [key, val] of Object.entries(dbPayload)) {
        params.push(val)
        setClauses.push(`${key} = $${params.length}`)
      }

      const updateRes = await client.query(
        `UPDATE site_settings
         SET ${setClauses.join(', ')}
         WHERE id = 1
         RETURNING id, shop_name, tagline, phone, whatsapp_number, email, address, city,
                   opening_hours, maps_url, instagram_url, about_text,
                   hero_fallback_headline, hero_fallback_subtext, show_rent_section,
                   show_prices_publicly, payment_qr_key, payment_instructions, created_at, updated_at`,
        params
      )

      const settings = formatSiteSettings(updateRes.rows[0])

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update',
        entity: 'site_settings',
        entityId: '1',
        details: payload,
      })

      return settings
    })

    return res.status(200).json({ data: updated })
  })
)

export default router
