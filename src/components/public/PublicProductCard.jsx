import React from 'react'
import { Link } from 'react-router-dom'
import OptimizedImage from './OptimizedImage'
import ProductPlaceholder from './ProductPlaceholder'
import PublicPrice from './PublicPrice'
import { isNewArrival } from '../../lib/publicApi'
import { formatProductSizesDisplay } from '../../lib/sizes'

function resolveCardModes(product) {
  if (Array.isArray(product?.modes) && product.modes.length > 0) {
    return product.modes
  }
  if (product?.listing_type === 'sale') return ['buy']
  if (product?.listing_type === 'rent') return ['rent']
  return ['buy', 'rent']
}

export default function PublicProductCard({
  product,
  priority = false,
  activeMode = 'all',
  showPrices = false,
  staggerIndex = null,
}) {
  const coverUrl = product.cover_url || product.photos?.[0]?.url || ''
  const secondaryUrl = product.photos?.[1]?.url || ''
  const coverAlt = product.photos?.[0]?.alt_text || product.name
  const secondaryAlt = product.photos?.[1]?.alt_text || `${product.name} alternate view`
  const isNew = isNewArrival(product.published_at, 14)
  const modes = resolveCardModes(product)
  const stockQty = Number(product.stock_quantity ?? (product.is_sold_out ? 0 : 1))
  const isSoldOut = Boolean(product.is_sold_out) || stockQty <= 0

  let displayRibbon = 'both'
  if (activeMode === 'buy' && modes.includes('buy')) {
    displayRibbon = 'buy'
  } else if (activeMode === 'rent' && modes.includes('rent')) {
    displayRibbon = 'rent'
  } else if (modes.length === 1) {
    displayRibbon = modes[0]
  }

  const priceMode =
    displayRibbon === 'buy' || displayRibbon === 'rent' ? displayRibbon : 'all'

  const ctaLabel = isSoldOut ? 'Sold out · Ask for similar' : 'View Details →'

  return (
    <Link
      to={`/product/${encodeURIComponent(product.slug)}`}
      style={
        staggerIndex !== null ? { '--card-idx': staggerIndex } : undefined
      }
      className={`group product-card-interactive block bg-surface rounded-2xl border border-sand overflow-hidden shadow-xs hover:border-gold/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 ${
        staggerIndex !== null ? 'mode-card-stagger' : ''
      }`}
    >
      <div className="relative aspect-[4/5] w-full bg-ivory-soft overflow-hidden">
        <OptimizedImage
          src={coverUrl}
          alt={coverAlt}
          width={480}
          widths={[320, 480, 768]}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          priority={priority}
          className={`w-full h-full object-cover transition-transform duration-700 ease-out ${
            secondaryUrl ? 'md:group-hover:scale-[1.02]' : 'boutique-zoom-img'
          }`}
          fallback={
            <ProductPlaceholder
              name={product.name}
              category={product.category}
              variant="card"
            />
          }
        />

        {secondaryUrl && (
          <OptimizedImage
            src={secondaryUrl}
            alt={secondaryAlt}
            width={480}
            widths={[320, 480, 768]}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="hidden md:block absolute inset-0 w-full h-full object-cover opacity-0 md:group-hover:opacity-100 transition-opacity duration-500 ease-out"
          />
        )}

        {isNew && (
          <div className="absolute top-3 left-3 z-10">
            <span className="px-2.5 py-0.5 rounded-full bg-gold-light text-ink border border-gold/60 text-[10px] font-bold uppercase tracking-[0.14em] shadow-xs">
              New
            </span>
          </div>
        )}

        {/* Mode Ribbon (Buy / Rent / Buy or Rent) */}
        <div className="absolute top-3 right-3 z-10">
          {displayRibbon === 'buy' ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-gold-light text-ink border border-gold/60 text-[10px] font-bold uppercase tracking-[0.12em] shadow-xs">
              Buy
            </span>
          ) : displayRibbon === 'rent' ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface/95 text-maroon border border-maroon text-[10px] font-bold uppercase tracking-[0.12em] shadow-xs">
              Rent
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface/95 text-ink border border-gold text-[10px] font-bold uppercase tracking-[0.1em] shadow-xs">
              Buy or Rent
            </span>
          )}
        </div>

        {isSoldOut ? (
          <span className="absolute bottom-3 left-3 z-10 px-2.5 py-1 rounded-full bg-ink/90 text-ivory text-[10px] font-bold uppercase tracking-[0.14em] shadow">
            Sold out
          </span>
        ) : stockQty === 1 ? (
          <span className="absolute bottom-3 left-3 z-10 px-2.5 py-1 rounded-full bg-ivory/95 text-maroon border border-gold/60 text-[10px] font-bold uppercase tracking-[0.12em] shadow-xs">
            Last piece
          </span>
        ) : null}
      </div>

      <div className="p-3 sm:p-4 space-y-1.5">
        {product.category && (
          <p className="text-xs font-medium text-gold-dark truncate">
            {product.category}
          </p>
        )}
        <h3 className="font-sans text-sm sm:text-base font-semibold text-ink leading-snug line-clamp-2 group-hover:text-maroon transition-colors">
          {product.name}
        </h3>
        {(() => {
          const sizeLabel = formatProductSizesDisplay(product)
          if (!sizeLabel) return null
          const prefix =
            Array.isArray(product.available_sizes) && product.available_sizes.length > 1
              ? 'Sizes '
              : 'Size '
          return (
            <p className="text-[11px] sm:text-xs text-ink-muted truncate">
              {prefix}
              {sizeLabel}
            </p>
          )
        })()}
        <PublicPrice
          showPrices={showPrices}
          prices={product.prices}
          mode={priceMode}
          variant="card"
        />
        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          <p className="text-[11px] font-semibold text-maroon whitespace-nowrap transition-opacity">
            <span className="hidden sm:inline">{ctaLabel}</span>
            <span className="sm:hidden">{isSoldOut ? 'Ask similar' : 'View →'}</span>
          </p>
          {!isSoldOut && stockQty > 1 && (
            <span className="text-[10px] font-medium text-emerald-800 whitespace-nowrap">
              In stock
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}
