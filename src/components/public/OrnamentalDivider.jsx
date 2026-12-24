import React from 'react'

export default function OrnamentalDivider({ className = '' }) {
  return (
    <div
      className={`flex items-center justify-center gap-3 my-2 ${className}`}
      aria-hidden="true"
    >
      <span className="h-px flex-1 max-w-[110px] bg-gradient-to-r from-transparent to-gold/60" />
      <svg
        width="22"
        height="14"
        viewBox="0 0 22 14"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="text-gold flex-shrink-0"
      >
        <path
          d="M11 1L14.5 7L11 13L7.5 7L11 1Z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <circle cx="3" cy="7" r="1.2" fill="currentColor" />
        <circle cx="19" cy="7" r="1.2" fill="currentColor" />
      </svg>
      <span className="h-px flex-1 max-w-[110px] bg-gradient-to-l from-transparent to-gold/60" />
    </div>
  )
}
