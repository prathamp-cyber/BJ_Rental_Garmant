import React, { useEffect } from 'react'
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react'
import { photoUrl } from '../../lib/api'
import GarmentPlaceholder from './GarmentPlaceholder'

export default function DeletePieceModal({
  piece,
  isDeleting = false,
  onCancel,
  onConfirm,
}) {
  useEffect(() => {
    if (!piece) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isDeleting) {
        onCancel?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [piece, isDeleting, onCancel])

  if (!piece) return null

  const activeBookings = Number(piece.active_booking_count ?? 0)
  const activeRefs = Array.isArray(piece.active_booking_refs) ? piece.active_booking_refs : []
  const totalTransactions = Number(piece.transaction_count ?? 0)
  const requiresForce = activeBookings > 0

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-ink/60 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-piece-title"
      data-testid="delete-piece-modal"
    >
      <div className="w-full max-w-md bg-surface rounded-2xl border border-sand shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 border-b border-sand flex items-start justify-between gap-3 bg-rose-50/70">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="delete-piece-title" className="font-display text-lg font-bold text-ink leading-snug">
                Are you sure you want to delete this product?
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Review the garment details below before continuing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            aria-label="Close confirmation dialog"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-black/5 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Product Preview Card */}
          <div className="flex items-center gap-3.5 p-3 rounded-xl border border-sand bg-ivory/70">
            <div className="w-16 h-16 rounded-lg overflow-hidden bg-maroon-deep border border-sand flex items-center justify-center flex-shrink-0">
              {piece.photo_url ? (
                <img
                  src={photoUrl(piece.photo_url, 240)}
                  alt={piece.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <GarmentPlaceholder category={piece.category} compact />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-bold text-ink text-sm truncate">{piece.name}</p>
              <p className="text-xs text-ink-muted font-mono">
                SKU: <span className="font-semibold text-ink">{piece.sku || '—'}</span>
              </p>
              <p className="text-[11px] text-ink-muted font-mono truncate">
                ID: {piece.id}
              </p>
            </div>
          </div>

          {/* Inventory & Transaction Impact Warning */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950 space-y-1.5 leading-relaxed">
            {requiresForce ? (
              <p className="text-rose-800 font-semibold">
                {piece.name} is currently on rent / has pending bookings
                {activeRefs.length > 0 ? ` (${activeRefs.slice(0, 3).join(', ')})` : ''}. If you
                delete it, it will be removed from inventory and from the website. Existing booking
                and sales records will remain intact. Do you still want to delete it?
              </p>
            ) : totalTransactions > 0 ? (
              <>
                <p className="font-semibold">
                  This action may affect inventory availability and public storefront listings.
                </p>
                <p>
                  This product has {totalTransactions} historical transaction(s). Deleting it will
                  archive it—removing it from the storefront and new orders while preserving all
                  historical invoices, payments, and bookings.
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold">
                  This action may affect inventory availability and public storefront listings.
                </p>
                <p>
                  This product has no transaction history and will be permanently removed from
                  inventory.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isDeleting}
              className="px-4 py-2.5 min-h-[44px] rounded-xl border border-sand text-sm font-semibold text-ink hover:bg-ivory-soft transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm?.(piece, { force: requiresForce })}
              disabled={isDeleting}
              data-testid="confirm-delete-piece-btn"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  {requiresForce ? 'Yes, delete anyway' : 'Delete Product'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
