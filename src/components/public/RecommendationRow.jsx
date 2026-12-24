import React, { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import PublicProductCard from './PublicProductCard'
import Reveal from './Reveal'

export default function RecommendationRow({
  title,
  subtitle = '',
  products = [],
  showPrices = false,
  minItems = 1,
}) {
  const trackRef = useRef(null)

  if (!Array.isArray(products) || products.length < minItems) {
    return null
  }

  const scrollByStep = (direction) => {
    const el = trackRef.current
    if (!el) return
    const step = Math.max(280, Math.round(el.clientWidth * 0.78))
    el.scrollBy({
      left: direction * step,
      behavior: 'smooth',
    })
  }

  const showDesktopArrows = products.length > 4

  return (
    <section className="pt-8 sm:pt-10 border-t border-sand space-y-5">
      <Reveal>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-sans text-xl sm:text-2xl font-semibold text-ink tracking-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="text-sm text-ink-muted mt-0.5">{subtitle}</p>
            )}
          </div>

          {showDesktopArrows && (
            <div className="hidden lg:flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollByStep(-1)}
                aria-label={`Scroll ${title} left`}
                className="w-9 h-9 rounded-full border border-sand bg-surface hover:border-maroon hover:text-maroon text-ink flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollByStep(1)}
                aria-label={`Scroll ${title} right`}
                className="w-9 h-9 rounded-full border border-sand bg-surface hover:border-maroon hover:text-maroon text-ink flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </Reveal>

      <div
        ref={trackRef}
        className={
          showDesktopArrows
            ? 'flex overflow-x-auto snap-x snap-mandatory gap-3.5 sm:gap-5 pb-2 no-scrollbar scroll-smooth'
            : 'flex overflow-x-auto snap-x snap-mandatory lg:grid lg:grid-cols-4 lg:overflow-visible gap-3.5 sm:gap-5 pb-2 lg:pb-0 no-scrollbar scroll-smooth'
        }
      >
        {products.map((item, idx) => (
          <div
            key={item.id || item.slug}
            className={
              showDesktopArrows
                ? 'w-[68%] sm:w-[44%] md:w-[31%] lg:w-[calc(25%-0.9375rem)] shrink-0 snap-start'
                : 'w-[68%] sm:w-[44%] md:w-[31%] lg:w-auto shrink-0 snap-start'
            }
          >
            <Reveal index={idx} stepMs={45} maxDelayMs={260}>
              <PublicProductCard product={item} showPrices={showPrices} />
            </Reveal>
          </div>
        ))}
      </div>
    </section>
  )
}
