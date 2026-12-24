export const IST_TODAY_SQL = `(now() AT TIME ZONE 'Asia/Kolkata')::date`

export const PIECE_AVAILABLE_SQL = `
  p.archived_at IS NULL
  AND p.operational_status = 'active'
  AND p.is_sold_out = false
  AND p.stock_quantity > 0
  AND (
    SELECT COUNT(*)::int FROM booking_items bi
    WHERE bi.piece_id = p.id AND bi.status = 'picked_up'
  ) < p.stock_quantity
`

export const BOOKING_ACTIVE_RENTAL_SQL = `b.kind IN ('rent', 'mixed') AND b.status = 'active'`

export const BOOKING_OVERDUE_RENTAL_SQL = `
  b.kind IN ('rent', 'mixed')
  AND b.status = 'active'
  AND b.due_date < ${IST_TODAY_SQL}
`

export const BOOKING_SALES_THIS_MONTH_SQL = `
  b.kind = 'sale'
  AND b.status = 'completed'
  AND b.rent_date >= date_trunc('month', ${IST_TODAY_SQL})::date
  AND b.rent_date < (date_trunc('month', ${IST_TODAY_SQL}) + interval '1 month')::date
`

export const BOOKING_DEPOSIT_HELD_SQL = `
  b.kind IN ('rent', 'mixed')
  AND b.status IN ('reserved', 'active')
  AND bf.deposit_held > 0
`
