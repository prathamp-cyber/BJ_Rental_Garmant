import React from 'react'

/**
 * Shared animated SVG checkmark badge in BJ Rental cream/brown palette.
 * `variant="icon"` renders only the SVG circle + tick; `variant="pill"` wraps it with a compact label.
 */
export default function AnimatedTick({
  size = 24,
  variant = 'icon',
  label = 'Saved',
  className = '',
}) {
  const svg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`admin-tick-wrap flex-shrink-0 ${variant === 'icon' ? className : ''}`}
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="1.9"
        className="admin-tick-circle text-brown"
        fill="#FAF4EA"
      />
      <path
        d="M7.5 12.4L10.6 15.4L16.8 9"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="admin-tick-check text-brown"
      />
    </svg>
  )

  if (variant === 'pill') {
    return (
      <span
        role="status"
        aria-live="polite"
        className={`admin-list-item inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cream border border-tan text-xs font-bold text-brown ${className}`}
      >
        {svg}
        <span>{label}</span>
      </span>
    )
  }

  return svg
}
