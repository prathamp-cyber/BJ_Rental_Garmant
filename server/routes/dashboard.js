import { Router } from 'express'
import { query } from '../db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import {
  BOOKING_ACTIVE_RENTAL_SQL,
  BOOKING_DEPOSIT_HELD_SQL,
  BOOKING_OVERDUE_RENTAL_SQL,
  BOOKING_SALES_THIS_MONTH_SQL,
  IST_TODAY_SQL,
  PIECE_AVAILABLE_SQL,
} from '../utils/metrics.js'

const router = Router()

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const result = await query(`
      WITH ist AS (
        SELECT ${IST_TODAY_SQL} AS today
      ),
      piece_stats AS (
        SELECT
          COUNT(*)::int AS total_pieces,
          COUNT(*) FILTER (WHERE ${PIECE_AVAILABLE_SQL})::int AS available_pieces,
          COUNT(*) FILTER (
            WHERE EXISTS (
              SELECT 1 FROM booking_items bi
              WHERE bi.piece_id = p.id AND bi.status = 'picked_up'
            )
          )::int AS rented_pieces
        FROM pieces p
        WHERE p.archived_at IS NULL
      ),
      booking_stats AS (
        SELECT
          COUNT(*) FILTER (WHERE ${BOOKING_ACTIVE_RENTAL_SQL})::int AS active_rentals,
          COUNT(*) FILTER (WHERE ${BOOKING_OVERDUE_RENTAL_SQL})::int AS overdue_bookings,
          COUNT(*) FILTER (
            WHERE b.kind IN ('rent', 'mixed')
              AND b.status = 'reserved'
              AND b.rent_date >= ist.today
              AND b.rent_date <= (ist.today + 7)
          )::int AS upcoming_pickups_7d,
          COUNT(*) FILTER (
            WHERE b.kind IN ('rent', 'mixed') AND b.status = 'active' AND b.due_date = ist.today
          )::int AS returns_due_today
        FROM bookings b
        CROSS JOIN ist
      ),
      sales_stats AS (
        SELECT
          COUNT(*)::int AS sales_this_month,
          COALESCE(SUM(bf.charges_total), 0)::numeric(10, 2) AS sales_amount_this_month
        FROM bookings b
        JOIN booking_financials bf ON bf.booking_id = b.id
        WHERE ${BOOKING_SALES_THIS_MONTH_SQL}
      ),
      deposit_stats AS (
        SELECT
          COALESCE(SUM(bf.deposit_held), 0)::numeric(10, 2) AS deposits_held
        FROM booking_financials bf
        JOIN bookings b ON b.id = bf.booking_id
        WHERE ${BOOKING_DEPOSIT_HELD_SQL}
      ),
      enquiry_stats AS (
        SELECT COUNT(*)::int AS new_enquiries
        FROM enquiries
        WHERE status = 'new'
      ),
      review_stats AS (
        SELECT COUNT(*)::int AS pending_reviews
        FROM reviews
        WHERE status = 'pending'
      )
      SELECT
        ps.total_pieces,
        ps.available_pieces,
        ps.rented_pieces,
        bs.active_rentals,
        bs.overdue_bookings,
        bs.upcoming_pickups_7d,
        bs.returns_due_today,
        ds.deposits_held,
        es.new_enquiries,
        rs.pending_reviews,
        ss.sales_this_month,
        ss.sales_amount_this_month
      FROM piece_stats ps
      CROSS JOIN booking_stats bs
      CROSS JOIN deposit_stats ds
      CROSS JOIN enquiry_stats es
      CROSS JOIN review_stats rs
      CROSS JOIN sales_stats ss
    `)

    const row = result.rows[0]
    return res.status(200).json({
      data: {
        totalPieces: row.total_pieces,
        availablePieces: row.available_pieces,
        rentedPieces: row.rented_pieces,
        activeRentals: row.active_rentals,
        overdueBookings: row.overdue_bookings,
        overdueRentals: row.overdue_bookings,
        upcomingPickups7d: row.upcoming_pickups_7d,
        upcomingPickups: row.upcoming_pickups_7d,
        returnsDueToday: row.returns_due_today,
        depositsHeld: Number(row.deposits_held),
        newEnquiries: row.new_enquiries,
        pendingReviews: row.pending_reviews,
        salesThisMonth: row.sales_this_month,
        salesAmountThisMonth: Number(row.sales_amount_this_month),
      },
    })
  })
)

export default router
