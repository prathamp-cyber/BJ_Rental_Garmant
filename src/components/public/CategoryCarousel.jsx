import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import OptimizedImage from './OptimizedImage'
import CategoryTileIcon from './CategoryTileIcon'
import { resolveCategoryCoverUrl, resolveCategoryObjectPosition } from '../../lib/categoryImages'

export default function CategoryCarousel({
  categories = [],
  renderHeader = null,
  ariaLabel = 'Shop categories',
}) {
  const trackRef = useRef(null)
  const dragStateRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  })
  const suppressClickRef = useRef(false)

  const [isDragging, setIsDragging] = useState(false)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(categories.length > 1)

  const syncScrollBounds = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
    setCanPrev(el.scrollLeft > 4)
    setCanNext(maxScroll > 4 && el.scrollLeft < maxScroll - 4)
  }, [])

  useEffect(() => {
    syncScrollBounds()
    const el = trackRef.current
    if (!el) return undefined

    let rafId = 0
    const onScroll = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0
          syncScrollBounds()
        })
      }
    }

    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', syncScrollBounds, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', syncScrollBounds)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [categories.length, syncScrollBounds])

  const scrollByCards = (direction) => {
    const el = trackRef.current
    if (!el) return
    const step = Math.max(280, Math.round(el.clientWidth * 0.72))
    el.scrollBy({ left: direction * step, behavior: 'smooth' })
  }

  const handlePointerDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    const el = trackRef.current
    if (!el) return
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    }
    suppressClickRef.current = false
  }

  const handlePointerMove = (e) => {
    const drag = dragStateRef.current
    if (!drag.active || e.pointerId !== drag.pointerId) return
    const el = trackRef.current
    if (!el) return
    const deltaX = e.clientX - drag.startX
    if (!drag.moved && Math.abs(deltaX) > 6) {
      drag.moved = true
      suppressClickRef.current = true
      setIsDragging(true)
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }
    if (drag.moved) {
      el.scrollLeft = drag.startScrollLeft - deltaX
    }
  }

  const endMouseDrag = (e) => {
    const drag = dragStateRef.current
    if (!drag.active) return
    const el = trackRef.current
    if (el && drag.moved && drag.pointerId !== null) {
      try {
        if (el.hasPointerCapture(drag.pointerId)) {
          el.releasePointerCapture(drag.pointerId)
        }
      } catch {
        // Ignore release errors
      }
    }
    dragStateRef.current.active = false
    dragStateRef.current.pointerId = null
    if (drag.moved) {
      setIsDragging(false)
      setTimeout(() => {
        suppressClickRef.current = false
      }, 60)
    }
  }

  const handleCardClickCapture = (e) => {
    if (suppressClickRef.current) {
      e.preventDefault()
      e.stopPropagation()
      suppressClickRef.current = false
    }
  }

  if (categories.length === 0) {
    return null
  }

  const navButtons = (
    <div className="hidden md:flex items-center gap-2">
      <button
        type="button"
        onClick={() => scrollByCards(-1)}
        disabled={!canPrev}
        aria-label="Scroll categories left"
        className="btn-interactive w-11 h-11 rounded-full border border-sand bg-surface hover:border-maroon text-ink hover:text-maroon disabled:opacity-35 disabled:hover:border-sand disabled:hover:text-ink flex items-center justify-center cursor-pointer disabled:cursor-default"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={() => scrollByCards(1)}
        disabled={!canNext}
        aria-label="Scroll categories right"
        className="btn-interactive w-11 h-11 rounded-full border border-sand bg-surface hover:border-maroon text-ink hover:text-maroon disabled:opacity-35 disabled:hover:border-sand disabled:hover:text-ink flex items-center justify-center cursor-pointer disabled:cursor-default"
      >
        <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  )

  return (
    <div className="space-y-5 sm:space-y-6">
      {renderHeader ? renderHeader({ navButtons, canPrev, canNext, scrollByCards }) : null}

      <div className="relative">
        <div
          ref={trackRef}
          role="region"
          aria-label={ariaLabel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endMouseDrag}
          onPointerCancel={endMouseDrag}
          onClickCapture={handleCardClickCapture}
          className={`flex gap-3.5 sm:gap-5 overflow-x-auto no-scrollbar pb-2 pt-0.5 -mx-4 px-4 sm:mx-0 sm:px-0 scroll-pl-4 sm:scroll-pl-0 ${
            isDragging
              ? 'cursor-grabbing select-none snap-none'
              : 'cursor-grab snap-x snap-mandatory scroll-smooth'
          }`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {categories.map((cat, idx) => {
            const coverSrc = resolveCategoryCoverUrl(cat)
            const objPosClass = resolveCategoryObjectPosition(cat)
            return (
              <Link
                key={cat.id}
                to={`/collections/${encodeURIComponent(cat.slug)}`}
                draggable={false}
                className="group product-card-interactive cta-arrow-group snap-start flex-shrink-0 w-[68vw] max-w-[260px] sm:w-[270px] sm:max-w-none md:w-[296px] lg:w-[310px] aspect-[4/3] relative block rounded-2xl overflow-hidden border border-sand bg-maroon-deep shadow-xs hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
              >
                <OptimizedImage
                  src={coverSrc}
                  alt={cat.name}
                  width={540}
                  widths={[360, 540]}
                  sizes="(max-width: 640px) 70vw, 320px"
                  priority={idx < 4}
                  className={`w-full h-full object-cover ${objPosClass} boutique-zoom-img pointer-events-none select-none`}
                  fallback={<CategoryTileIcon slug={cat.slug} name={cat.name} />}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-10 bg-gradient-to-t from-maroon-deep/95 via-maroon-deep/30 to-transparent pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-10 ring-1 ring-inset ring-gold/15 rounded-2xl pointer-events-none"
                />

                <div className="absolute inset-x-0 bottom-0 z-20 p-3.5 sm:p-5 flex items-end justify-between gap-2.5 text-white">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg sm:text-xl font-bold leading-tight truncate">
                      {cat.name}
                    </h3>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-gold-light">
                      <span>Explore Collection</span>
                      <ArrowRight className="w-3.5 h-3.5 cta-arrow flex-shrink-0" />
                    </p>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      </div>
    </div>
  )
}
