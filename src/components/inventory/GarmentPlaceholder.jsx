import React from 'react'
import { SHOP_CONFIG } from '../../config/shop'

export default function GarmentPlaceholder({ category, compact = false, hidden = false }) {
  return (
    <div
      className={`image-placeholder relative w-full h-full bg-gradient-to-br from-ivory via-[#FBF3E7] to-[#F3E6D3] flex-col items-center justify-center text-center overflow-hidden ${
        compact ? 'p-1.5' : 'p-5'
      } ${hidden ? 'hidden' : 'flex'}`}
    >
      {/* Subtle decorative gold inner frame */}
      {!compact && (
        <div className="pointer-events-none absolute inset-2.5 rounded-lg border border-gold/40" />
      )}

      {/* Simple inline-SVG boutique hanger */}
      <svg
        viewBox="0 0 64 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={compact ? 'w-5 h-5 text-gold-dark' : 'w-14 h-12 text-gold-dark mb-2'}
        aria-hidden="true"
      >
        <path
          d="M32 14a4.5 4.5 0 1 0-4.5-4.5c0 1.6.85 3 2.15 3.8L32 15.5l22.5 13.5A3.2 3.2 0 0 1 52.85 35H11.15a3.2 3.2 0 0 1-1.65-6L32 15.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M21 35h22"
          stroke="#B8862F"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>

      {!compact && (
        <>
          <span className="font-display text-base sm:text-lg font-bold tracking-wide text-ink line-clamp-1">
            {category || 'Bridal & Occasion Couture'}
          </span>
          <span className="mt-1 text-[10px] uppercase tracking-[0.18em] text-gold-dark font-semibold">
            {SHOP_CONFIG.name}
          </span>
        </>
      )}
    </div>
  )
}
