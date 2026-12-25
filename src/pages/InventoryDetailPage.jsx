import React, { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  ArrowLeft,
  CalendarPlus,
  RefreshCw,
  AlertCircle,
  Edit3,
  Trash2,
  Calendar,
  User,
  Clock
} from 'lucide-react'
import { api, photoUrl } from '../lib/api'
import { formatDateIST } from '../lib/dates'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import StatusBadge from '../components/inventory/StatusBadge'
import BookingStatusBadge from '../components/bookings/BookingStatusBadge'
import GarmentPlaceholder from '../components/inventory/GarmentPlaceholder'
import PieceForm from '../components/inventory/PieceForm'
import DeletePieceModal from '../components/inventory/DeletePieceModal'

export default function InventoryDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [piece, setPiece] = useState(null)
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0)
  const [bookings, setBookings] = useState([])
  const [bookingsError, setBookingsError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Edit Mode state
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const activeControllerRef = useRef(null)
  const isSavingRef = useRef(false)
  const deleteBusyRef = useRef(false)

  const loadPieceAndBookings = useCallback(async ({ silent = false } = {}) => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort()
    }
    const controller = new AbortController()
    activeControllerRef.current = controller

    if (!silent) {
      setLoading(true)
    }
    setError(null)
    setBookingsError(null)

    try {
      const [pieceRes, bookingsRes] = await Promise.allSettled([
        api.getPieceById(id, { signal: controller.signal }),
        api.getPieceBookings(id, { signal: controller.signal }),
      ])

      if (activeControllerRef.current !== controller) return

      if (pieceRes.status === 'rejected') {
        throw pieceRes.reason
      }
      setPiece(pieceRes.value)
      if (!silent) {
        setSelectedPhotoIdx(0)
      }

      if (bookingsRes.status === 'fulfilled') {
        setBookings(bookingsRes.value || [])
      } else if (!isAbortError(bookingsRes.reason)) {
        console.error('Error loading booking history for piece:', bookingsRes.reason)
        setBookingsError(formatErrorMessage(bookingsRes.reason, 'Failed to load booking history for this piece.'))
        setBookings([])
      }
    } catch (err) {
      if (isAbortError(err) || activeControllerRef.current !== controller) return
      console.error('Error loading piece details:', err)
      setError(formatErrorMessage(err, 'Garment piece not found or failed to load.'))
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null
        setLoading(false)
      }
    }
  }, [id])

  useEffect(() => {
    if (id) loadPieceAndBookings()
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort()
      }
    }
  }, [id, loadPieceAndBookings])

  useFocusAndSyncRefresh(
    () => {
      if (id) loadPieceAndBookings({ silent: true })
    },
    {
      enabled: Boolean(id),
      pause: isEditing || isSaving || isDeleting || showDeleteModal,
    }
  )

  const handleEditSubmit = async (formData) => {
    if (isSavingRef.current) return
    isSavingRef.current = true
    setIsSaving(true)
    setSubmitError(null)

    try {
      const updatePayload = {
        sku: formData.sku || undefined,
        name: formData.name,
        category: formData.category,
        size: formData.size,
        available_sizes: Array.isArray(formData.available_sizes) ? formData.available_sizes : undefined,
        size_availability: formData.size_availability,
        color: formData.color || null,
        available_for_rent: Boolean(formData.available_for_rent),
        available_for_sale: Boolean(formData.available_for_sale),
        sale_price: formData.sale_price,
        sale_discount: formData.sale_discount,
        rent_price: formData.rent_price,
        default_deposit: formData.default_deposit,
        stock_quantity: formData.stock_quantity,
        status: formData.status,
        listing_type: formData.listing_type,
        is_published: Boolean(formData.is_published),
        is_featured: Boolean(formData.is_featured),
        is_sold_out: Boolean(formData.is_sold_out),
        public_description: formData.public_description || null,
        ...(Array.isArray(formData.photos) ? { photos: formData.photos } : {}),
      }

      const updatedPiece = await api.updatePiece(id, updatePayload)

      setPiece(updatedPiece)
      setSelectedPhotoIdx(0)
      setIsEditing(false)
      if (updatedPiece?._warnings?.includes('no_photo')) {
        toast.warning(
          'Garment piece published without a photo — a placeholder is shown on the website.'
        )
      } else {
        toast.success('Garment piece details updated successfully!')
      }
    } catch (err) {
      console.error('Error updating piece:', err)
      const msg = formatErrorMessage(err, 'Failed to update garment piece.')
      setSubmitError(msg)
      toast.error(msg)
    } finally {
      isSavingRef.current = false
      setIsSaving(false)
    }
  }

  const handleConfirmDelete = async (_modalPiece, { force = false } = {}) => {
    if (!piece || deleteBusyRef.current) return
    deleteBusyRef.current = true
    setIsDeleting(true)
    try {
      const res = await api.deletePiece(piece.id, { force })
      setShowDeleteModal(false)
      toast.success(
        res?.message || `"${piece.name}" was removed from inventory and the website.`
      )
      navigate('/admin/inventory', { replace: true })
    } catch (err) {
      if (err?.status === 409 && err?.payload?.requiresConfirmation) {
        const refs = Array.isArray(err.payload.activeBookings)
          ? err.payload.activeBookings.map((b) => b.booking_no).filter(Boolean)
          : []
        setPiece((prev) =>
          prev
            ? {
                ...prev,
                active_booking_count: Math.max(1, refs.length),
                active_booking_refs: refs,
              }
            : prev
        )
      } else {
        setShowDeleteModal(false)
        toast.error(formatErrorMessage(err, `Failed to delete "${piece.name}".`))
      }
    } finally {
      deleteBusyRef.current = false
      setIsDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="py-16 text-center">
        <RefreshCw className="w-8 h-8 animate-spin text-brown mx-auto mb-3" />
        <p className="text-sm font-medium text-ink-muted">Loading garment piece details...</p>
      </div>
    )
  }

  if (error && !piece) {
    return (
      <div className="space-y-6 max-w-xl mx-auto mt-8">
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span>{error || 'Piece not found'}</span>
        </div>
        <Link
          to="/admin/inventory"
          className="inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold text-ink hover:text-brown"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Inventory
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6 sm:space-y-8 max-w-4xl mx-auto">
      {/* Top Header & Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          to="/admin/inventory"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-ink-muted hover:text-brown transition-colors self-start"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Inventory
        </Link>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {!isEditing && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-surface border border-beige hover:bg-beige/40 text-ink font-semibold text-sm rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Edit3 className="w-4 h-4 text-brown" /> Edit Piece Details
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDeleteModal(true)}
            data-testid="detail-delete-piece-btn"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-beige/40 border border-brown/35 hover:bg-brown text-ink hover:text-white font-semibold text-sm rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" /> Delete Product
          </button>
        </div>
      </div>

      {/* MAIN SECTION: EDIT FORM or DISPLAY CARD */}
      {isEditing && submitError && (
        <div role="alert" className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span>{submitError}</span>
        </div>
      )}
      {isEditing ? (
        <PieceForm
          key={piece.id}
          initialValues={piece}
          onSubmit={handleEditSubmit}
          isSubmitting={isSaving}
          title="Edit Garment Details"
          submitText="Update Piece Details"
          onCancel={() => {
            setSubmitError(null)
            setIsEditing(false)
          }}
        />
      ) : (
        <div className="bg-surface rounded-xl border border-beige shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-2">
          {/* Photo Gallery / Placeholder View */}
          <div className="bg-beige/40 border-b md:border-b-0 md:border-r border-beige flex flex-col">
            {(() => {
              const gallery =
                Array.isArray(piece.photos) && piece.photos.length > 0
                  ? piece.photos
                  : piece.photo_url
                    ? [{ id: 'cover', url: piece.photo_url, alt_text: piece.name }]
                    : []
              const activePhoto = gallery[selectedPhotoIdx] || gallery[0] || null
              return (
                <>
                  <div className="relative aspect-[4/3] md:aspect-square max-h-[360px] sm:max-h-none bg-beige/40 flex items-center justify-center flex-1">
                    {activePhoto?.url ? (
                      <img
                        src={photoUrl(activePhoto.url, 1000)}
                        alt={activePhoto.alt_text || piece.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.target.style.display = 'none'
                          const fallback = e.target.parentElement.querySelector('.image-placeholder')
                          if (fallback) fallback.style.display = 'flex'
                        }}
                      />
                    ) : null}
                    <GarmentPlaceholder category={piece.category} hidden={Boolean(activePhoto?.url)} />
                  </div>
                  {gallery.length > 1 && (
                    <div className="p-2.5 border-t border-beige flex items-center gap-2 overflow-x-auto bg-surface">
                      {gallery.map((ph, idx) => (
                        <button
                          key={ph.id || idx}
                          type="button"
                          onClick={() => setSelectedPhotoIdx(idx)}
                          className={`relative w-14 h-14 rounded-lg overflow-hidden border-2 flex-shrink-0 cursor-pointer ${
                            idx === selectedPhotoIdx ? 'border-brown' : 'border-beige opacity-75 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={photoUrl(ph.url, 200)}
                            alt={ph.alt_text || piece.name}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )
            })()}
          </div>

          {/* Details View */}
          <div className="p-5 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brown bg-cream border border-tan px-2.5 py-1 rounded">
                  {piece.category}
                </span>
                <StatusBadge status={piece.status} />
              </div>

              <h1 className="font-sans text-2xl sm:text-3xl font-semibold text-ink leading-snug">
                {piece.name}
              </h1>

              {/* Website & Mode Badges */}
              {(() => {
                const lt = piece.listing_type || 'both'
                const canBuy = lt === 'sale' || lt === 'both'
                const canRent = lt === 'rent' || lt === 'both'
                const missingSale = canBuy && !(Number(piece.sale_price) > 0)
                const missingRent = canRent && !(Number(piece.rent_price) > 0)
                return (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold border bg-beige/40 text-ink border-beige">
                      {lt === 'sale' ? 'Sale' : lt === 'rent' ? 'Rent' : 'Both (Sale & Rent)'}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        piece.is_published
                          ? 'bg-cream text-brown border-tan'
                          : 'bg-beige/40 text-ink-muted border-beige'
                      }`}
                    >
                      {piece.is_published ? 'Published on Website' : 'Unpublished Draft'}
                    </span>
                    {piece.is_featured && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-beige text-ink border border-tan/50">
                        Featured
                      </span>
                    )}
                    {piece.is_sold_out && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-ink text-cream">
                        Sold Out
                      </span>
                    )}
                    {missingSale && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-beige/60 text-ink border border-tan">
                        Sale price not set
                      </span>
                    )}
                    {missingRent && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-beige/60 text-ink border border-tan">
                        Rent price not set
                      </span>
                    )}
                  </div>
                )
              })()}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 py-4 border-y border-beige">
                <div>
                  <span className="text-xs text-ink-muted font-medium block">SKU</span>
                  <span className="text-sm font-mono font-bold text-ink">{piece.sku || '—'}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted font-medium block">Stock Quantity</span>
                  <span className="text-base font-bold text-ink">
                    {Number(piece.stock_quantity ?? (piece.is_sold_out ? 0 : 1))} unit(s)
                  </span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted font-medium block">Size</span>
                  <span className="text-base font-bold text-ink">{piece.size || 'Not specified'}</span>
                </div>
                {piece.color && (
                  <div>
                    <span className="text-xs text-ink-muted font-medium block">Colour</span>
                    <span className="text-base font-bold text-ink">{piece.color}</span>
                  </div>
                )}
                {(piece.available_for_sale ?? (piece.listing_type === 'sale' || piece.listing_type === 'both')) && (
                  <div>
                    <span className="text-xs text-ink-muted font-medium block">Selling Price</span>
                    {Number(piece.sale_price) > 0 ? (
                      <div>
                        <span className="text-lg sm:text-xl font-extrabold text-brown">
                          ₹{Number(piece.sale_price).toLocaleString('en-IN')}
                        </span>
                        {Number(piece.sale_discount) > 0 && (
                          <span className="block text-[11px] text-ink-muted">
                            Discount: ₹{Number(piece.sale_discount).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-beige/60 text-ink border border-tan">
                        Sale price not set
                      </span>
                    )}
                  </div>
                )}
                {(piece.available_for_rent ?? (piece.listing_type === 'rent' || piece.listing_type === 'both')) && (
                  <div>
                    <span className="text-xs text-ink-muted font-medium block">Rent Price &amp; Deposit</span>
                    {Number(piece.rent_price) > 0 ? (
                      <div>
                        <span className="text-lg sm:text-xl font-extrabold text-ink">
                          ₹{Number(piece.rent_price).toLocaleString('en-IN')}
                        </span>
                        <span className="block text-[11px] text-ink-muted">
                          Deposit: ₹{Number(piece.default_deposit || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ) : (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-beige/60 text-ink border border-tan">
                        Rent price not set
                      </span>
                    )}
                  </div>
                )}
              </div>

              {piece.public_description && (
                <div className="text-sm text-ink bg-cream/60 border border-beige rounded-xl p-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block mb-1">
                    Website Description
                  </span>
                  <p className="text-ink-muted leading-relaxed">{piece.public_description}</p>
                </div>
              )}

              <div className="text-xs text-ink-muted">
                Added on {formatDateIST(piece.created_at)}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-4 border-t border-beige flex flex-col sm:flex-row gap-2.5">
              {piece.is_sold_out ? (
                <button
                  type="button"
                  disabled
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl text-ink-muted font-semibold text-sm bg-beige/40 border border-beige cursor-not-allowed"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Piece currently sold out
                </button>
              ) : piece.status !== 'available' ? (
                <button
                  type="button"
                  disabled
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl text-ink-muted font-semibold text-sm bg-beige/40 border border-beige cursor-not-allowed"
                >
                  <CalendarPlus className="w-4 h-4" />
                  {`Piece currently ${piece.status === 'in_cleaning' ? 'in cleaning' : piece.status === 'rented' ? 'rented out' : piece.status}`}
                </button>
              ) : (
                <>
                  {(piece.listing_type === 'sale' || piece.listing_type === 'both' || !piece.listing_type) &&
                    (Number(piece.sale_price) > 0 ? (
                      <Link
                        to={`/admin/bookings/new?kind=sale&piece_id=${piece.id}`}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl text-white font-semibold text-sm transition-colors shadow-xs bg-brown hover:bg-brown-mid"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        Record Sale
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl text-ink font-semibold text-sm bg-beige/60 hover:bg-beige/60 border border-tan transition-colors cursor-pointer"
                      >
                        Set Sale Price
                      </button>
                    ))}
                  {(piece.listing_type === 'rent' || piece.listing_type === 'both' || !piece.listing_type) &&
                    (Number(piece.rent_price) > 0 ? (
                      <Link
                        to={`/admin/bookings/new?kind=rent&piece_id=${piece.id}`}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl text-brown font-semibold text-sm transition-colors bg-cream hover:bg-brown hover:text-white border border-tan"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        Record Rental
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl text-ink font-semibold text-sm bg-beige/60 hover:bg-beige/60 border border-tan transition-colors cursor-pointer"
                      >
                        Set Rent Price
                      </button>
                    ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ORDER HISTORY SECTION */}
      <div className="bg-surface rounded-xl border border-beige p-5 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between border-b border-beige pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
              <Calendar className="w-5 h-5 text-brown" />
              Order &amp; Rental History
            </h2>
            <p className="text-sm text-ink-muted">Sales and rentals recorded for this piece</p>
          </div>
          <span className="bg-beige/40 border border-beige text-ink text-xs font-semibold px-2.5 py-1 rounded-full">
            Total: {bookings.length}
          </span>
        </div>

        {bookingsError ? (
          <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
            <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
            <span className="flex-1">{bookingsError}</span>
            <button
              onClick={loadPieceAndBookings}
              className="px-3 py-1.5 bg-surface border border-beige hover:bg-cream text-ink font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : bookings.length === 0 ? (
          <div className="text-center py-8 bg-cream rounded-xl border border-dashed border-beige">
            <Clock className="w-8 h-8 text-ink-muted/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-ink">No transactions recorded yet</p>
            <p className="text-xs text-ink-muted mt-0.5">
              Sales and rentals linked to this piece will automatically appear here.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked History (< sm) */}
            <div className="block sm:hidden divide-y divide-beige">
              {bookings.map((booking) => (
                <div key={booking.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link to={`/admin/bookings/${booking.id}`} className="font-bold text-ink hover:text-brown text-sm">
                        {booking.customer_name}
                      </Link>
                      {booking.customer_phone && (
                        <div className="text-xs text-ink-muted">{booking.customer_phone}</div>
                      )}
                    </div>
                    <BookingStatusBadge
                      kind={booking.kind}
                      status={booking.status}
                      overdueDays={booking.financials?.overdue_days}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>
                      {booking.kind === 'rent' ? 'Rental Period: ' : 'Sale Date: '}
                      <strong className="text-ink">
                        {booking.kind === 'rent'
                          ? `${booking.rent_date} → ${booking.due_date}`
                          : booking.rent_date}
                      </strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= sm) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-sm text-ink-muted">
                <thead className="bg-beige/40 text-xs text-ink uppercase font-semibold border-b border-beige">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Dates</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-beige">
                  {bookings.map((booking) => (
                    <tr key={booking.id} className="hover:bg-cream transition-colors">
                      <td className="px-4 py-3 font-medium text-ink">
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-ink-muted" />
                          <div>
                            <Link
                              to={`/admin/bookings/${booking.id}`}
                              className="hover:text-brown transition-colors font-semibold"
                            >
                              {booking.customer_name}
                            </Link>
                            {booking.customer_phone && (
                              <div className="text-xs text-ink-muted">{booking.customer_phone}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-ink whitespace-nowrap">
                        {booking.kind === 'rent'
                          ? `${booking.rent_date} → ${booking.due_date}`
                          : booking.rent_date}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <BookingStatusBadge
                          kind={booking.kind}
                          status={booking.status}
                          overdueDays={booking.financials?.overdue_days}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <DeletePieceModal
        piece={showDeleteModal ? piece : null}
        isDeleting={isDeleting}
        onCancel={() => !isDeleting && setShowDeleteModal(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
