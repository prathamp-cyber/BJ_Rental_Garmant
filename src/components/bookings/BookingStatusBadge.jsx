import React from 'react'

export function TransactionKindBadge({ kind }) {
  const isSale = kind === 'sale'
  const isMixed = kind === 'mixed'
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${
        isSale
          ? 'bg-maroon-light text-maroon border-maroon-border'
          : isMixed
            ? 'bg-amber-50 text-gold-dark border-gold/60'
            : 'bg-gold-light text-ink border-gold/50'
      }`}
    >
      {isSale ? 'Sale' : isMixed ? 'Rent + Buy' : 'Rental'}
    </span>
  )
}

export default function BookingStatusBadge({ kind = 'rent', status, overdueDays = 0 }) {
  if (kind === 'sale') {
    if (status === 'cancelled') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-ivory-soft text-ink-muted border border-sand">
          <span className="w-1.5 h-1.5 rounded-full bg-ink-muted" />
          Cancelled
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
        Sold
      </span>
    )
  }

  if (status === 'active' && Number(overdueDays) > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
        Overdue ({overdueDays}d)
      </span>
    )
  }

  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
        Active Rental
      </span>
    )
  }

  if (status === 'reserved') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-900 border border-sky-200">
        <span className="w-1.5 h-1.5 rounded-full bg-sky-600" />
        Reserved
      </span>
    )
  }

  if (status === 'returned') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
        Returned
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-ivory-soft text-ink-muted border border-sand">
      <span className="w-1.5 h-1.5 rounded-full bg-ink-muted" />
      Cancelled
    </span>
  )
}
