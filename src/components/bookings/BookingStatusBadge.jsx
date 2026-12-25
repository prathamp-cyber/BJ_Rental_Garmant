import React from 'react'

export function TransactionKindBadge({ kind }) {
  const isSale = kind === 'sale'
  const isMixed = kind === 'mixed'
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${
        isSale
          ? 'bg-beige text-ink border-tan'
          : isMixed
            ? 'bg-beige/70 text-brown-mid border-tan'
            : 'bg-cream text-brown border-tan/50'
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
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-beige/40 text-ink-muted border border-tan/40">
          <span className="w-1.5 h-1.5 rounded-full bg-ink-muted" />
          Cancelled
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-cream text-brown border border-tan">
        <span className="w-1.5 h-1.5 rounded-full bg-brown" />
        Sold
      </span>
    )
  }

  if (status === 'active' && Number(overdueDays) > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-brown text-white border border-ink">
        <span className="w-1.5 h-1.5 rounded-full bg-beige" />
        Overdue ({overdueDays}d)
      </span>
    )
  }

  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-beige text-ink border border-tan">
        <span className="w-1.5 h-1.5 rounded-full bg-brown-mid" />
        Active Rental
      </span>
    )
  }

  if (status === 'reserved') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-beige/70 text-brown border border-tan">
        <span className="w-1.5 h-1.5 rounded-full bg-brown" />
        Reserved
      </span>
    )
  }

  if (status === 'returned') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-cream text-brown border border-tan">
        <span className="w-1.5 h-1.5 rounded-full bg-brown" />
        Returned
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-beige/40 text-ink-muted border border-tan/40">
      <span className="w-1.5 h-1.5 rounded-full bg-ink-muted" />
      Cancelled
    </span>
  )
}
