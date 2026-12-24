import React from 'react'

export default function StatusBadge({ status }) {
  const statusConfigs = {
    available: {
      label: 'Available',
      bg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      dot: 'bg-emerald-600',
    },
    rented: {
      label: 'Rented Out',
      bg: 'bg-amber-50 text-amber-900 border-amber-200',
      dot: 'bg-amber-600',
    },
    in_cleaning: {
      label: 'In Cleaning',
      bg: 'bg-sky-50 text-sky-900 border-sky-200',
      dot: 'bg-sky-600',
    },
  }

  const config = statusConfigs[status] || {
    label: status,
    bg: 'bg-ivory-soft text-ink border-sand',
    dot: 'bg-ink-muted',
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${config.bg}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  )
}
