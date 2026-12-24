import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import BookingStatusBadge, { TransactionKindBadge } from './BookingStatusBadge'
import GarmentPlaceholder from '../inventory/GarmentPlaceholder'
import { photoUrl } from '../../lib/api'
import { Calendar, Phone, ArrowRight } from 'lucide-react'

function formatRupees(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export default function BookingTable({ bookings = [] }) {
  const navigate = useNavigate()
  if (bookings.length === 0) {
    return (
      <div className="bg-surface rounded-xl border border-sand p-8 sm:p-12 text-center shadow-sm">
        <div className="w-12 h-12 rounded-full bg-maroon-light flex items-center justify-center mx-auto mb-4 text-maroon">
          <Calendar className="w-6 h-6" />
        </div>
        <h3 className="font-display text-xl font-bold text-ink mb-1">No Transactions Found</h3>
        <p className="text-sm text-ink-muted mb-6">
          There are no garment sales or rentals matching your filters.
        </p>
        <Link
          to="/admin/new-entry"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-maroon text-white rounded-xl text-sm font-semibold hover:bg-maroon-hover transition-colors shadow-sm"
        >
          New Entry
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Mobile Stacked Card View (< sm screens) */}
      <div className="block sm:hidden space-y-3">
        {bookings.map((booking) => {
          const piece = booking.piece || {}
          const itemCount = Array.isArray(booking.items) ? booking.items.length : 1
          const isRental = booking.kind === 'rent' || booking.kind === 'mixed'
          const overdueDays = Number(booking.financials?.overdue_days || 0)
          return (
            <div
              key={booking.id}
              onClick={() => navigate(`/admin/bookings/${booking.id}`)}
              className="bg-surface rounded-xl border border-sand p-4 shadow-xs space-y-3 cursor-pointer hover:border-maroon/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-2 border-b border-sand pb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-maroon-light text-maroon border border-maroon-border flex items-center justify-center font-bold text-xs flex-shrink-0">
                    {booking.customer_name?.charAt(0)?.toUpperCase() || 'C'}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-maroon">
                        {booking.booking_no}
                      </span>
                      <span className="font-bold text-ink text-sm truncate">{booking.customer_name}</span>
                    </div>
                    <div className="text-xs text-ink-muted flex items-center gap-1 mt-0.5">
                      <Phone className="w-3 h-3 text-ink-muted" />
                      {booking.customer_phone}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <TransactionKindBadge kind={booking.kind} />
                  <BookingStatusBadge
                    kind={booking.kind}
                    status={booking.status}
                    overdueDays={overdueDays}
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-maroon-deep overflow-hidden flex-shrink-0 border border-sand flex items-center justify-center">
                  {piece.photo_url ? (
                    <img
                      src={photoUrl(piece.photo_url, 480)}
                      alt={piece.name}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.target.style.display = 'none'
                        const fallback = e.target.parentElement.querySelector('.image-placeholder')
                        if (fallback) fallback.style.display = 'flex'
                      }}
                    />
                  ) : null}
                  <GarmentPlaceholder compact hidden={Boolean(piece.photo_url)} />
                </div>
                <div className="flex-1 min-w-0">
                  <Link
                    to={`/admin/inventory/${piece.id}`}
                    className="font-bold text-ink hover:text-maroon transition-colors text-sm truncate block"
                  >
                    {piece.name || 'Unknown Piece'}
                    {itemCount > 1 ? ` (+${itemCount - 1} more)` : ''}
                  </Link>
                  <div className="text-xs text-ink-muted flex items-center gap-2">
                    <span className="truncate">{piece.category}</span>
                    <span>•</span>
                    <span className="font-mono bg-ivory-soft border border-sand px-1.5 py-0.5 rounded text-[11px] text-ink">
                      {piece.size}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>
                  Amount: <strong className="text-ink">{formatRupees(booking.financials?.charges_total)}</strong>
                </span>
                {isRental && (
                  <span>
                    Deposit: <strong className="text-ink">{formatRupees(booking.financials?.deposit_held)}</strong>
                  </span>
                )}
              </div>

              <div className="pt-1 flex items-center justify-between gap-2">
                <div className="text-xs text-ink-muted">
                  {isRental ? (
                    <span>
                      Period: <strong className="text-ink">{booking.rent_date} &rarr; {booking.due_date}</strong>
                    </span>
                  ) : (
                    <span>
                      Sale Date: <strong className="text-ink">{booking.rent_date}</strong>
                    </span>
                  )}
                </div>
                <Link
                  to={`/admin/bookings/${booking.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-maroon hover:text-white bg-maroon-light hover:bg-maroon border border-maroon-border px-4 py-2 rounded-lg transition-colors min-h-[44px]"
                >
                  Details <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )
        })}
      </div>

      {/* Desktop & Tablet Table View (sm+ screens) */}
      <div className="hidden sm:block bg-surface rounded-xl border border-sand shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-ink-muted">
            <thead className="bg-ivory-soft text-xs text-ink uppercase font-semibold border-b border-sand">
              <tr>
                <th className="px-5 py-3.5">Booking / Customer</th>
                <th className="px-4 py-3.5">Type</th>
                <th className="px-4 py-3.5">Garment Piece</th>
                <th className="px-4 py-3.5">Dates</th>
                <th className="px-4 py-3.5">Amount / Deposit</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand">
              {bookings.map((booking) => {
                const piece = booking.piece || {}
                const itemCount = Array.isArray(booking.items) ? booking.items.length : 1
                const isRental = booking.kind === 'rent' || booking.kind === 'mixed'
                const overdueDays = Number(booking.financials?.overdue_days || 0)
                return (
                  <tr
                    key={booking.id}
                    tabIndex={0}
                    onClick={() => navigate(`/admin/bookings/${booking.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        navigate(`/admin/bookings/${booking.id}`)
                      }
                    }}
                    className="hover:bg-ivory/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-ivory/70"
                  >
                    <td className="px-5 py-4 font-medium text-ink">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-maroon-light text-maroon border border-maroon-border flex items-center justify-center font-bold text-xs flex-shrink-0">
                          {booking.customer_name?.charAt(0)?.toUpperCase() || 'C'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-maroon">
                              {booking.booking_no}
                            </span>
                            <span className="font-bold text-ink">{booking.customer_name}</span>
                          </div>
                          <div className="text-xs text-ink-muted flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-ink-muted" />
                            {booking.customer_phone}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      <TransactionKindBadge kind={booking.kind} />
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-maroon-deep overflow-hidden flex-shrink-0 border border-sand flex items-center justify-center">
                          {piece.photo_url ? (
                            <img
                              src={photoUrl(piece.photo_url, 480)}
                              alt={piece.name}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.target.style.display = 'none'
                                const fallback = e.target.parentElement.querySelector('.image-placeholder')
                                if (fallback) fallback.style.display = 'flex'
                              }}
                            />
                          ) : null}
                          <GarmentPlaceholder compact hidden={Boolean(piece.photo_url)} />
                        </div>
                        <div>
                          <Link
                            to={`/admin/inventory/${piece.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-semibold text-ink hover:text-maroon transition-colors line-clamp-1"
                          >
                            {piece.name || 'Unknown Piece'}
                            {itemCount > 1 ? ` (+${itemCount - 1} more)` : ''}
                          </Link>
                          <div className="text-xs text-ink-muted flex items-center gap-2">
                            <span>{piece.category}</span>
                            <span>•</span>
                            <span className="font-mono bg-ivory-soft border border-sand px-1.5 py-0.5 rounded text-[11px] text-ink">
                              {piece.size}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap text-ink font-medium text-xs sm:text-sm">
                      {isRental ? `${booking.rent_date} → ${booking.due_date}` : booking.rent_date}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap text-xs">
                      <div className="font-bold text-ink">
                        {formatRupees(booking.financials?.charges_total)}
                      </div>
                      {isRental && (
                        <div className="text-ink-muted mt-0.5">
                          Dep: {formatRupees(booking.financials?.deposit_held)}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      <BookingStatusBadge
                        kind={booking.kind}
                        status={booking.status}
                        overdueDays={overdueDays}
                      />
                    </td>

                    <td className="px-5 py-4 whitespace-nowrap text-right">
                      <Link
                        to={`/admin/bookings/${booking.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-maroon hover:text-white bg-maroon-light hover:bg-maroon border border-maroon-border px-3.5 py-2 rounded-lg transition-colors min-h-[44px]"
                      >
                        Details <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
