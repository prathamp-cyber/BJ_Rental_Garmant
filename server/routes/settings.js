import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import { formatSettings } from '../utils/serializers.js'

const router = Router()

const updateSettingsSchema = z.object({
  late_fee_per_day: z.coerce.number().finite().min(0, 'late_fee_per_day must be >= 0'),
  late_fee_grace_days: z.coerce.number().int().min(0, 'late_fee_grace_days must be >= 0'),
  default_rental_days: z.coerce.number().int().min(1, 'default_rental_days must be >= 1'),
})

const SELECT_SETTINGS_SQL = `
  SELECT id, late_fee_per_day, late_fee_grace_days, default_rental_days, created_at, updated_at
  FROM shop_settings
  WHERE id = 1
`

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    let result = await query(SELECT_SETTINGS_SQL)
    if (result.rows.length === 0) {
      await query(
        `INSERT INTO shop_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`,
        [],
        { readOnly: false }
      )
      result = await query(SELECT_SETTINGS_SQL)
    }
    return res.status(200).json({ data: formatSettings(result.rows[0]) })
  })
)

router.put(
  '/',
  asyncHandler(async (req, res) => {
    const payload = updateSettingsSchema.parse(req.body)

    const updated = await withTransaction(async (client) => {
      const updateRes = await client.query(
        `INSERT INTO shop_settings (id, late_fee_per_day, late_fee_grace_days, default_rental_days)
         VALUES (1, $1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET
           late_fee_per_day = EXCLUDED.late_fee_per_day,
           late_fee_grace_days = EXCLUDED.late_fee_grace_days,
           default_rental_days = EXCLUDED.default_rental_days
         RETURNING id, late_fee_per_day, late_fee_grace_days, default_rental_days, created_at, updated_at`,
        [payload.late_fee_per_day, payload.late_fee_grace_days, payload.default_rental_days]
      )
      const settings = formatSettings(updateRes.rows[0])

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update',
        entity: 'shop_settings',
        entityId: '1',
        details: {
          late_fee_per_day: settings.late_fee_per_day,
          late_fee_grace_days: settings.late_fee_grace_days,
          default_rental_days: settings.default_rental_days,
        },
      })

      return settings
    })

    return res.status(200).json({ data: updated })
  })
)

export default router
