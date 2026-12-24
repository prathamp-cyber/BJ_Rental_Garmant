import { query } from '../db.js'
import { AppError } from '../middleware/errorHandler.js'

/**
 * Verify that each locked piece has available stock_quantity for the given rental period,
 * throwing a 409 naming the conflicting booking if overlapping reservations fill capacity.
 */
export async function assertRentalCapacity(
  client,
  pieceRows,
  rentDate,
  dueDate,
  excludeBookingId = null
) {
  if (!Array.isArray(pieceRows) || pieceRows.length === 0) return
  const pieceIds = pieceRows.map((p) => p.id)

  const overlapRes = await client.query(
    `SELECT
       bi.piece_id,
       p.name AS piece_name,
       b.booking_no,
       TO_CHAR(bi.rent_date, 'YYYY-MM-DD') AS rent_date,
       TO_CHAR(bi.due_date, 'YYYY-MM-DD') AS due_date
     FROM booking_items bi
     JOIN pieces p ON p.id = bi.piece_id
     JOIN bookings b ON b.id = bi.booking_id
     WHERE bi.piece_id = ANY($1::uuid[])
       AND bi.status IN ('reserved', 'picked_up')
       AND bi.period && daterange($2::date, $3::date, '[]')
       AND ($4::uuid IS NULL OR bi.booking_id <> $4::uuid)
     ORDER BY bi.rent_date ASC`,
    [pieceIds, rentDate, dueDate, excludeBookingId]
  )

  const overlapsByPiece = new Map()
  for (const row of overlapRes.rows) {
    if (!overlapsByPiece.has(row.piece_id)) {
      overlapsByPiece.set(row.piece_id, [])
    }
    overlapsByPiece.get(row.piece_id).push(row)
  }

  for (const piece of pieceRows) {
    const conflicts = overlapsByPiece.get(piece.id) || []
    const capacity = Math.max(0, Number(piece.stock_quantity ?? (piece.is_sold_out ? 0 : 1)))
    if (conflicts.length >= capacity) {
      const c = conflicts[0]
      if (c) {
        throw new AppError(
          409,
          `Piece "${c.piece_name}" is already booked from ${c.rent_date} to ${c.due_date} (${c.booking_no}).`
        )
      }
      throw new AppError(409, `Piece "${piece.name}" has no available units for these dates.`)
    }
  }
}

export async function throwConflictFromExclusionError(
  err,
  pieceIds,
  rentDate,
  dueDate,
  excludeBookingId = null
) {
  if (err?.code === '23P01') {
    try {
      const conflictRes = await query(
        `SELECT
           p.name AS piece_name,
           b.booking_no,
           TO_CHAR(bi.rent_date, 'YYYY-MM-DD') AS rent_date,
           TO_CHAR(bi.due_date, 'YYYY-MM-DD') AS due_date
         FROM booking_items bi
         JOIN pieces p ON p.id = bi.piece_id
         JOIN bookings b ON b.id = bi.booking_id
         WHERE bi.piece_id = ANY($1::uuid[])
           AND bi.status IN ('reserved', 'picked_up')
           AND bi.period && daterange($2::date, $3::date, '[]')
           AND ($4::uuid IS NULL OR bi.booking_id <> $4::uuid)
         ORDER BY bi.rent_date ASC
         LIMIT 1`,
        [pieceIds, rentDate, dueDate, excludeBookingId]
      )

      if (conflictRes.rows.length > 0) {
        const c = conflictRes.rows[0]
        throw new AppError(
          409,
          `Piece "${c.piece_name}" is already booked from ${c.rent_date} to ${c.due_date} (${c.booking_no}).`
        )
      }
    } catch (lookupErr) {
      if (lookupErr instanceof AppError) {
        throw lookupErr
      }
      // Fall back to generic 409 overlap message if conflict lookup fails
    }

    throw new AppError(409, 'Selected dates overlap an existing booking for one or more pieces.')
  }

  throw err
}
