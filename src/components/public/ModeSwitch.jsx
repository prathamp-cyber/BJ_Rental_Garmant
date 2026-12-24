import React from 'react'

export function normalizePublicMode(raw, { allowAll = false } = {}) {
  const val = String(raw || '').trim().toLowerCase()
  if (allowAll && val === 'all') return 'all'
  if (val === 'rent') return 'rent'
  if (val === 'buy') return 'buy'
  return allowAll ? 'all' : 'buy'
}

const MODE_LABELS = {
  all: 'All',
  buy: 'Buy',
  rent: 'Rent',
}

export function StaticModeBadge({ mode = 'buy', isSoldOut = false, className = '' }) {
  if (isSoldOut && mode === 'rent') return null
  const isRent = mode === 'rent'
  const label = isRent ? 'Rent Only' : 'Buy Only'

  return (
    <div
      className={`inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-full font-display text-xs sm:text-sm font-bold uppercase tracking-[0.14em] border ${
        isRent
          ? 'bg-surface text-maroon border-maroon'
          : 'bg-gold-light text-ink border-gold'
      } ${className}`}
    >
      <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-gold flex-shrink-0" />
      <span>{label}</span>
    </div>
  )
}

export default function ModeSwitch({
  value = 'buy',
  onChange,
  includeAll = false,
  counts = null,
  size = 'md',
  showSweep = true,
  label = 'Browse mode',
  className = '',
}) {
  const options = includeAll ? ['all', 'buy', 'rent'] : ['buy', 'rent']
  const activeIndex = Math.max(0, options.indexOf(value))
  const isLarge = size === 'lg'

  const handleSelect = (e, opt) => {
    e.preventDefault()
    if (opt !== value) {
      onChange?.(opt)
    }
  }

  const handleKeyDown = (e, idx) => {
    let nextIdx = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % options.length
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + options.length) % options.length
    } else if (e.key === 'Home') {
      nextIdx = 0
    } else if (e.key === 'End') {
      nextIdx = options.length - 1
    }
    if (nextIdx === null) return
    e.preventDefault()
    const nextValue = options[nextIdx]
    onChange?.(nextValue)
    const buttons = e.currentTarget.parentElement?.querySelectorAll('[role="radio"]')
    buttons?.[nextIdx]?.focus?.({ preventScroll: true })
  }

  return (
    <div className={`inline-flex flex-col max-w-full ${className}`}>
      <div
        role="radiogroup"
        aria-label={label}
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        className={`relative inline-grid p-1 rounded-full bg-surface border border-sand shadow-xs max-w-full ${
          isLarge ? 'min-w-[216px] sm:min-w-[264px]' : ''
        }`}
      >
        {/* Sliding gold thumb */}
        <div
          aria-hidden="true"
          style={{
            width: `calc((100% - 8px) / ${options.length})`,
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
          }}
          className="mode-switch-thumb absolute top-1 bottom-1 left-1 rounded-full bg-gold-light border border-gold/60 shadow-xs pointer-events-none"
        />

        {options.map((opt, idx) => {
          const selected = opt === value
          const count =
            counts && typeof counts[opt] === 'number' ? counts[opt] : null

          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onClick={(e) => handleSelect(e, opt)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full font-display uppercase tracking-[0.14em] font-bold transition-colors min-h-[44px] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon focus-visible:ring-offset-1 ${
                isLarge
                  ? 'px-4 sm:px-6 text-xs sm:text-sm'
                  : 'px-3 sm:px-4 text-[11px] sm:text-xs'
              } ${
                selected ? 'text-ink' : 'text-ink-muted hover:text-maroon'
              }`}
            >
              {selected && (
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-gold flex-shrink-0"
                />
              )}
              <span>{MODE_LABELS[opt]}</span>
              {count !== null && (
                <span
                  className={`font-sans tracking-normal text-[10px] sm:text-[11px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                    selected
                      ? 'bg-ink/10 text-ink'
                      : 'bg-ivory-soft text-ink-muted'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {showSweep && (
        <div
          className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-sand/60"
          aria-hidden="true"
        >
          <div key={value} className="mode-sweep-bar h-full w-full bg-gold" />
        </div>
      )}
    </div>
  )
}
