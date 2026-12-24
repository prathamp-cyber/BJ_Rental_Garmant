import React from 'react'

function getIconPaths(slug, name) {
  const key = String(slug || name || '').trim().toLowerCase()

  if (key.includes('bridal') || key.includes('lehenga')) {
    return (
      <>
        <path d="M18 10l6 3 6-3 1.5 5.5L24 18l-7.5-2.5L18 10z" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M16 19.5h16l6 18.5c-4.5 1.8-9.5 1.8-14 0-4.5 1.8-9.5 1.8-14 0l6-18.5z" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M21 20l-3 17.5m6-18v18.5m3-18l3 17.5" strokeWidth="1.1" opacity="0.65" />
      </>
    )
  }

  if (key.includes('choli') || key.includes('chaniya')) {
    return (
      <>
        <path d="M17 11l7 3 7-3 2 5-9 3-9-3 2-5z" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M16 20h16l5 17.5H11L16 20z" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="24" cy="28" r="2.2" strokeWidth="1.2" opacity="0.7" />
        <path d="M14 33.5h20" strokeWidth="1.1" opacity="0.65" />
      </>
    )
  }

  if (key.includes('gown') || key.includes('reception') || key.includes('anarkali')) {
    return (
      <>
        <path d="M19 9.5l5 3 5-3 2 6.5-7 2-7-2 2-6.5z" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M18 18h12l7.5 20.5c-5 1.5-9.5 1.5-13.5 0-4 1.5-8.5 1.5-13.5 0L18 18z" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M17 26.5c4.5 1.5 9.5 1.5 14 0" strokeWidth="1.1" opacity="0.6" />
      </>
    )
  }

  if (key.includes('saree') || key.includes('sari') || key.includes('indo')) {
    return (
      <>
        <path d="M16 10.5h16l-2 9.5H18l-2-9.5z" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M18 20l12-5.5 4.5 23.5h-21L18 20z" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M14.5 29l18-7" strokeWidth="1.2" opacity="0.75" />
        <path d="M21 24v14m4.5-15.5V38" strokeWidth="1.1" opacity="0.55" />
      </>
    )
  }

  if (key.includes('engagement')) {
    return (
      <>
        <path d="M18 11l6 3 6-3 1.5 6.5-7.5 2.2-7.5-2.2L18 11z" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M17 20h14l5.5 18H11.5L17 20z" strokeWidth="1.6" strokeLinejoin="round" />
        <polygon points="24,12 26,14 24,16 22,14" fill="currentColor" stroke="none" opacity="0.75" />
      </>
    )
  }

  return (
    <>
      <path d="M17 11.5l7 2.8 7-2.8 2 6-9 2.5-9-2.5 2-6z" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M15.5 20.5h17l4.5 17.5h-26l4.5-17.5z" strokeWidth="1.6" strokeLinejoin="round" />
      <polygon points="24,24 27.5,28.5 24,33 20.5,28.5" strokeWidth="1.2" opacity="0.65" />
    </>
  )
}

export default function CategoryTileIcon({ slug, name, className = '' }) {
  return (
    <div
      className={`w-full h-full flex items-center justify-center pb-14 sm:pb-12 relative select-none overflow-hidden ${className}`}
      style={{
        background: 'radial-gradient(circle at 50% 34%, #FBF3E7 0%, #EFE1CA 100%)',
      }}
      aria-hidden="true"
    >
      {/* Delicate Mughal archway & filigree frame */}
      <svg
        viewBox="0 0 240 180"
        fill="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect x="8" y="8" width="224" height="164" rx="12" stroke="#B8862F" strokeOpacity="0.35" strokeWidth="1" />
        <path
          d="M 48 172 L 48 76 C 48 42 84 22 120 14 C 156 22 192 42 192 76 L 192 172"
          stroke="#7A1023"
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
        <polygon points="120,24 124,29 120,34 116,29" fill="#B8862F" fillOpacity="0.6" />
      </svg>

      <div
        className="relative z-10 w-12 h-12 sm:w-16 sm:h-16 md:w-20 md:h-20 rounded-full flex items-center justify-center border border-gold/55 shadow-xs"
        style={{ background: 'rgba(122, 16, 35, 0.06)' }}
      >
        <svg
          viewBox="0 0 48 48"
          fill="none"
          stroke="currentColor"
          className="w-7 h-7 sm:w-10 sm:h-10 md:w-12 md:h-12 text-maroon"
        >
          {getIconPaths(slug, name)}
        </svg>
      </div>
    </div>
  )
}
