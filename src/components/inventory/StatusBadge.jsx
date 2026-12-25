import React from 'react'

export default function StatusBadge({ status }) {
  const statusConfigs = {
    available: {
      label: 'Available',
      bg: 'bg-cream text-brown border-tan',
      dot: 'bg-brown',
    },
    rented: {
      label: 'Rented Out',
      bg: 'bg-beige text-ink border-tan',
      dot: 'bg-brown-mid',
    },
    in_cleaning: {
      label: 'In Cleaning',
      bg: 'bg-brown text-cream border-brown',
      dot: 'bg-beige',
    },
  }

  const config = statusConfigs[status] || {
    label: status,
    bg: 'bg-beige/40 text-ink border-tan/50',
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
