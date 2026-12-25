import React from 'react'
import { Link } from 'react-router-dom'
import StatusBadge from './StatusBadge'
import GarmentPlaceholder from './GarmentPlaceholder'
import { photoUrl } from '../../lib/api'
import { Tag, Check, Globe, Star, Trash2 } from 'lucide-react'

export default function PieceCard({
  piece,
  selectable = false,
  selected = false,
  onToggleSelect,
  onRequestDelete,
}) {
  const {
    id,
    sku,
    name,
    category,
    size,
    available_for_rent,
    available_for_sale,
    listing_type = 'both',
    sale_price,
    rent_price,
    stock_quantity = 1,
    photo_url,
    status,
    is_published,
    is_featured,
    is_sold_out,
  } = piece

  const canBuy =
    available_for_sale !== undefined
      ? Boolean(available_for_sale)
      : listing_type === 'sale' || listing_type === 'both'
  const canRent =
    available_for_rent !== undefined
      ? Boolean(available_for_rent)
      : listing_type === 'rent' || listing_type === 'both'
  const modeLabel =
    canBuy && canRent ? 'Rent & Sell' : canBuy ? 'Sell Only' : 'Rent Only'
  const modeBadgeClass =
    canBuy && !canRent
      ? 'bg-maroon-light text-maroon border-maroon-border'
      : canRent && !canBuy
        ? 'bg-gold-light text-ink border-gold/50'
        : 'bg-ivory-soft text-ink border-sand'
  const missingSalePrice = canBuy && !(Number(sale_price) > 0)
  const missingRentPrice = canRent && !(Number(rent_price) > 0)
  const hasPhoto = Number(piece.photo_count ?? (piece.photos?.length || (photo_url ? 1 : 0))) > 0

  const handleCheckboxClick = (e) => {
    e.preventDefault()
    e.stopPropagation()
    onToggleSelect?.(id)
  }

  const handleDeleteClick = (e) => {
    e.preventDefault()
    e.stopPropagation()
    onRequestDelete?.(piece)
  }

  return (
    <Link
      to={`/admin/inventory/${id}`}
      className={`group bg-surface rounded-xl border shadow-sm hover:shadow-md transition-all duration-200 flex flex-col overflow-hidden ${
        selected ? 'border-maroon ring-2 ring-maroon/25' : 'border-sand hover:border-gold'
      }`}
    >
      {/* Image / Placeholder Container */}
      <div className="relative aspect-[4/3] w-full bg-maroon-deep overflow-hidden flex items-center justify-center">
        {photo_url ? (
          <img
            src={photoUrl(photo_url, 480)}
            alt={name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            onError={(e) => {
              e.target.style.display = 'none'
              const fallback = e.target.parentElement.querySelector('.image-placeholder')
              if (fallback) fallback.style.display = 'flex'
            }}
          />
        ) : null}
        <GarmentPlaceholder category={category} hidden={Boolean(photo_url)} />

        {/* Multi-select checkbox */}
        {selectable && (
          <button
            type="button"
            onClick={handleCheckboxClick}
            aria-label={selected ? `Deselect ${name}` : `Select ${name}`}
            aria-pressed={selected}
            className="absolute top-1 left-1 w-11 h-11 flex items-center justify-center cursor-pointer z-10 rounded-xl"
          >
            <span
              className={`w-7 h-7 rounded-lg border flex items-center justify-center shadow-sm transition-colors ${
                selected
                  ? 'bg-maroon border-maroon text-white'
                  : 'bg-surface/95 border-sand text-ink hover:border-maroon'
              }`}
            >
              {selected && <Check className="w-4 h-4 stroke-[3]" />}
            </span>
          </button>
        )}

        {/* Status Badge overlay */}
        <div className="absolute top-3 right-3">
          <StatusBadge status={status} />
        </div>

        {/* Sold out ribbon overlay */}
        {is_sold_out && (
          <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded bg-ink/90 text-ivory text-[10px] font-extrabold uppercase tracking-wider shadow">
            Sold Out
          </span>
        )}
      </div>

      {/* Details Container */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-ink-muted">
            <span className="inline-flex items-center gap-1 text-maroon bg-maroon-light border border-maroon-border px-2 py-0.5 rounded font-semibold uppercase tracking-wider text-[10px] truncate">
              <Tag className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{category}</span>
            </span>
            {size ? (
              <span className="bg-ivory-soft text-ink border border-sand px-2 py-0.5 rounded font-mono font-medium flex-shrink-0 max-w-[45%] truncate">
                Size: {size}
              </span>
            ) : null}
          </div>

          <h3 className="font-bold text-ink text-base group-hover:text-maroon transition-colors line-clamp-1">
            {name}
          </h3>

          {/* Mode & Website listing badges */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${modeBadgeClass}`}
            >
              {modeLabel}
            </span>
            {is_published ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                <Globe className="w-2.5 h-2.5" />
                Published
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-ivory-soft text-ink-muted border border-sand">
                Draft
              </span>
            )}
            {is_featured && (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold-light text-ink border border-gold/50">
                <Star className="w-2.5 h-2.5" />
                Featured
              </span>
            )}
            {!hasPhoto && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-ivory-soft text-ink-muted border border-sand">
                No photo
              </span>
            )}
            {missingSalePrice && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                Sale price not set
              </span>
            )}
            {missingRentPrice && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                Rent price not set
              </span>
            )}
            {Number(stock_quantity) > 1 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-ivory-soft text-ink border border-sand">
                Stock: {stock_quantity}
              </span>
            )}
          </div>
        </div>

        {/* Price & Action */}
        <div className="pt-2.5 border-t border-sand flex items-end justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            {canBuy && (
              <div className="text-xs">
                <span className="text-ink-muted">Sale: </span>
                {missingSalePrice ? (
                  <span className="font-semibold text-amber-800">Not set</span>
                ) : (
                  <span className="font-extrabold text-ink text-sm">
                    ₹{Number(sale_price).toLocaleString('en-IN')}
                  </span>
                )}
              </div>
            )}
            {canRent && (
              <div className="text-xs">
                <span className="text-ink-muted">Rent: </span>
                {missingRentPrice ? (
                  <span className="font-semibold text-amber-800">Not set</span>
                ) : (
                  <span className="font-extrabold text-ink text-sm">
                    ₹{Number(rent_price).toLocaleString('en-IN')}
                  </span>
                )}
              </div>
            )}
            {sku && (
              <div className="text-[10px] font-mono text-ink-muted/80 truncate">{sku}</div>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {onRequestDelete && (
              <button
                type="button"
                onClick={handleDeleteClick}
                aria-label={`Delete ${name}`}
                title={`Delete ${name}`}
                data-testid={`delete-piece-${id}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-maroon/35 bg-ivory-soft hover:bg-maroon-deep text-ink hover:text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
            <span className="text-xs font-semibold text-maroon group-hover:translate-x-0.5 transition-transform">
              View &rarr;
            </span>
          </div>
        </div>
      </div>
    </Link>
  )
}
