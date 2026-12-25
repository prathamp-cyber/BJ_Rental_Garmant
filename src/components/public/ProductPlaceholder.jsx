import React from 'react'

function renderSilhouetteIcon(name, category) {
  const key = `${String(name || '')} ${String(category || '')}`.trim().toLowerCase()

  if (/choli|chaniya|ghagra|festive/.test(key)) {
    return (
      <>
        <path d="M17 11l7 3 7-3 2 5-9 3-9-3 2-5z" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M16 20h16l5 17.5H11L16 20z" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M14 33.5h20" strokeWidth="1.1" opacity="0.65" />
        <circle cx="24" cy="27.5" r="2" strokeWidth="1.2" opacity="0.65" />
      </>
    )
  }

  if (/gown|anarkali|reception|engagement/.test(key)) {
    return (
      <>
        <path d="M19 9.5l5 3 5-3 2 6.5-7 2-7-2 2-6.5z" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M18 18h12l7.5 20.5c-5 1.5-9.5 1.5-13.5 0-4 1.5-8.5 1.5-13.5 0L18 18z" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M17 26.5c4.5 1.5 9.5 1.5 14 0" strokeWidth="1.1" opacity="0.6" />
      </>
    )
  }

  if (/saree|sari|drape|indo[\s-]*western/.test(key)) {
    return (
      <>
        <path d="M16 10.5h16l-2 9.5H18l-2-9.5z" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M18 20l12-5.5 4.5 23.5h-21L18 20z" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M14.5 29l18-7" strokeWidth="1.2" opacity="0.7" />
        <path d="M21 24v14m4.5-15.5V38" strokeWidth="1.1" opacity="0.5" />
      </>
    )
  }

  // Default bridal lehenga couture silhouette
  return (
    <>
      <path d="M18 10l6 3 6-3 1.5 5.5L24 18l-7.5-2.5L18 10z" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M16 19.5h16l6 18.5c-4.5 1.8-9.5 1.8-14 0-4.5 1.8-9.5 1.8-14 0l6-18.5z" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M21 20l-3 17.5m6-18v18.5m3-18l3 17.5" strokeWidth="1.1" opacity="0.55" />
    </>
  )
}

function resolveCardTheme(name, category) {
  const key = `${String(name || '')} ${String(category || '')}`.toLowerCase()
  if (/wine|maroon|crimson|velvet|espresso|bronze/.test(key)) {
    return {
      bg: 'radial-gradient(circle at 50% 34%, #4A2E1F 0%, #2B1D14 100%)',
      border: '#E6D3B3',
      archStroke: '#E6D3B3',
      ringBg: 'rgba(250, 244, 234, 0.08)',
      iconStroke: '#E6D3B3',
      titleCls: 'text-ivory/90',
      subCls: 'text-gold-light/85',
    }
  }
  return {
    bg: 'radial-gradient(circle at 50% 34%, #FAF4EA 0%, #E6D3B3 100%)',
    border: '#A07C54',
    archStroke: '#4A2E1F',
    ringBg: 'rgba(74, 46, 31, 0.06)',
    iconStroke: '#4A2E1F',
    titleCls: 'text-ink',
    subCls: 'text-gold-dark',
  }
}

export default function ProductPlaceholder({
  name = '',
  category = '',
  variant = 'card',
  className = '',
}) {
  const label = name ? `${name}` : 'BJ Rental Couture Piece'
  const isDetail = variant === 'detail'
  const isCategory = variant === 'category'
  const theme = resolveCardTheme(name, category)

  return (
    <div
      role="img"
      aria-label={label}
      style={{ background: theme.bg }}
      className={`aspect-[4/5] w-full h-full flex flex-col items-center justify-center p-4 text-center select-none relative overflow-hidden ${className}`}
    >
      {/* Decorative architectural wedding frame in brand colors */}
      <svg
        viewBox="0 0 240 300"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect
          x="10"
          y="10"
          width="220"
          height="280"
          rx="12"
          stroke={theme.border}
          strokeOpacity="0.4"
          strokeWidth="1"
        />
        <path
          d="M 38 282 L 38 118 C 38 66 78 36 120 26 C 162 36 202 66 202 118 L 202 282"
          stroke={theme.archStroke}
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
        <polygon points="120,38 124,44 120,50 116,44" fill="#B8862F" fillOpacity="0.7" />
      </svg>

      <div className="flex flex-col items-center justify-center gap-3 relative z-10 px-2">
        <div
          className={`rounded-full flex items-center justify-center border border-gold/55 shadow-xs ${
            isDetail ? 'w-24 h-24 sm:w-28 sm:h-28' : 'w-16 h-16 sm:w-20 sm:h-20'
          }`}
          style={{ background: theme.ringBg }}
        >
          <svg
            viewBox="0 0 48 48"
            fill="none"
            stroke={theme.iconStroke}
            aria-hidden="true"
            className={isDetail ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-10 h-10 sm:w-12 sm:h-12'}
          >
            {renderSilhouetteIcon(name, category)}
          </svg>
        </div>

        {!isCategory && (
          <div className="space-y-0.5 max-w-[16ch]">
            <span
              className={`font-brand uppercase tracking-[0.18em] font-semibold block ${theme.subCls} ${
                isDetail ? 'text-[10px]' : 'text-[9px]'
              }`}
            >
              BJ Rental
            </span>
            <span
              className={`font-display font-semibold block leading-tight line-clamp-2 ${theme.titleCls} ${
                isDetail ? 'text-sm sm:text-base' : 'text-xs'
              }`}
            >
              {category || 'Bridal & Occasion Edit'}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
