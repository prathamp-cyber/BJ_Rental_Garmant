import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import OptimizedImage from './OptimizedImage'
import ProductPlaceholder from './ProductPlaceholder'
import PublicPrice from './PublicPrice'
import { isNewArrival } from '../../lib/publicApi'

function resolveAvailabilityLabel(product, activeMode = 'ALL') {
  const modes = Array.isArray(product?.modes) && product.modes.length > 0
    ? product.modes
    : product?.listing_type === 'sale'
      ? ['buy']
      : product?.listing_type === 'rent'
        ? ['rent']
        : ['buy', 'rent']

  if (activeMode === 'buy' && modes.includes('buy')) return { label: 'Available to Buy', priceMode: 'buy' }
  if (activeMode === 'rent' && modes.includes('rent')) return { label: 'Available to Rent', priceMode: 'rent' }
  if (modes.includes('buy') && modes.includes('rent')) return { label: 'Buy or Rent', priceMode: 'all' }
  if (modes.includes('buy')) return { label: 'Available to Buy', priceMode: 'buy' }
  return { label: 'Available to Rent', priceMode: 'rent' }
}

export default function NewArrivalCard({
  product,
  showPrices = false,
  activeMode = 'ALL',
  priority = false,
  variant = 'editorial',
}) {
  const coverUrl = product.cover_url || product.photos?.[0]?.url || ''
  const secondaryUrl = product.photos?.[1]?.url || ''
  const coverAlt = product.photos?.[0]?.alt_text || product.name
  const isNew = isNewArrival(product.created_at || product.published_at, 30)
  const { label: availabilityLabel, priceMode } = resolveAvailabilityLabel(product, activeMode)
  const href = `/product/${encodeURIComponent(product.slug)}`

  if (variant === 'spotlight-horizontal') {
    return (
      <Link
        to={href}
        className="group grid grid-cols-12 gap-4 sm:gap-5 items-center bg-surface border border-sand/90 p-3 sm:p-4 transition-colors duration-300 hover:border-maroon/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
      >
        <div className="col-span-5 relative aspect-[3/4] bg-ivory-soft overflow-hidden">
          <OptimizedImage
            src={coverUrl}
            alt={coverAlt}
            width={480}
            widths={[320, 480, 640]}
            sizes="(max-width: 1024px) 40vw, 220px"
            priority={priority}
            className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            fallback={
              <ProductPlaceholder name={product.name} category={product.category} variant="card" />
            }
          />
          {isNew && (
            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-ivory/95 text-maroon border border-gold/60 text-[10px] font-bold uppercase tracking-[0.18em]">
              New
            </span>
          )}
        </div>

        <div className="col-span-7 min-w-0 py-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            <span className="text-maroon truncate">{product.category || 'Bridal & Couture'}</span>
            <span aria-hidden="true">·</span>
            <span>{product.is_sold_out ? 'Sold Out' : availabilityLabel}</span>
          </div>

          <h3 className="font-display text-xl sm:text-2xl font-bold text-ink group-hover:text-maroon transition-colors leading-tight line-clamp-2">
            {product.name}
          </h3>

          <PublicPrice
            showPrices={showPrices}
            prices={product.prices}
            mode={priceMode}
            variant="card"
          />

          <div className="pt-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-maroon group-hover:gap-2.5 transition-all">
              <span>View Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </Link>
    )
  }

  const isLead = variant === 'spotlight-lead'

  return (
    <Link
      to={href}
      className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-4"
    >
      <div
        className={`relative w-full overflow-hidden bg-ivory-soft border border-sand/80 transition-colors duration-300 group-hover:border-maroon/40 ${
          isLead ? 'aspect-[4/5] lg:aspect-[5/6]' : 'aspect-[3/4]'
        }`}
      >
        <OptimizedImage
          src={coverUrl}
          alt={coverAlt}
          width={isLead ? 960 : 640}
          widths={isLead ? [480, 768, 960] : [320, 480, 768]}
          sizes={
            isLead
              ? '(max-width: 1024px) 100vw, 55vw'
              : '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
          }
          priority={priority}
          className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          fallback={
            <ProductPlaceholder name={product.name} category={product.category} variant="card" />
          }
        />

        {secondaryUrl && (
          <OptimizedImage
            src={secondaryUrl}
            alt={`${product.name} alternate view`}
            width={isLead ? 960 : 640}
            widths={isLead ? [480, 768] : [320, 480]}
            sizes={
              isLead
                ? '(max-width: 1024px) 100vw, 55vw'
                : '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
            }
            className="hidden md:block absolute inset-0 w-full h-full object-cover opacity-0 transition-opacity duration-500 ease-out group-hover:opacity-100"
          />
        )}

        <div className="absolute top-3 left-3 flex items-center gap-2">
          {isNew && (
            <span className="px-2.5 py-1 bg-ivory/95 text-maroon border border-gold/60 text-[10px] font-bold uppercase tracking-[0.2em]">
              New
            </span>
          )}
          {product.is_sold_out && (
            <span className="px-2.5 py-1 bg-ink/85 text-ivory text-[10px] font-bold uppercase tracking-[0.16em]">
              Sold Out
            </span>
          )}
        </div>
      </div>

      <div className={isLead ? 'pt-4 sm:pt-5 space-y-2' : 'pt-3.5 space-y-1.5'}>
        <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          <span className="text-maroon truncate">{product.category || 'Collection'}</span>
          <span className="flex-shrink-0">{availabilityLabel}</span>
        </div>

        <h3
          className={`font-display font-bold text-ink group-hover:text-maroon transition-colors leading-snug ${
            isLead ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-xl'
          }`}
        >
          {product.name}
        </h3>

        <div className="flex items-center justify-between gap-3 pt-0.5">
          <PublicPrice
            showPrices={showPrices}
            prices={product.prices}
            mode={priceMode}
            variant="card"
          />
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.15em] text-maroon group-hover:translate-x-0.5 transition-transform ml-auto">
            <span>View Details</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </Link>
  )
}
