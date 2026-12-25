import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Loader2,
  Calendar,
  User,
  Phone,
  MapPin,
  Shirt,
  AlertTriangle,
  IndianRupee,
  Check,
  X,
} from 'lucide-react'
import { addDaysLocalIST, todayLocalIST } from '../../lib/dates'
import { api, photoUrl } from '../../lib/api'
import { isAbortError } from '../../lib/httpClient'
import { normalizeStoredPhone, sanitizePhoneInput } from '../../lib/phone'
import GarmentPlaceholder from '../inventory/GarmentPlaceholder'

export default function BookingForm({
  kind = 'sale',
  onKindChange,
  salePieces = [],
  rentPieces = [],
  loadingRentPieces = false,
  onRentDatesChange,
  shopSettings = null,
  preselectedPieceId = null,
  onSubmit,
  isSubmitting = false,
}) {
  const todayStr = todayLocalIST()
  const defaultRentalDays = Number(shopSettings?.default_rental_days || 3)
  const defaultDueStr = addDaysLocalIST(Math.max(1, defaultRentalDays - 1))

  const activePieces = kind === 'rent' ? rentPieces : salePieces
  const preselectedIsAvailable = Boolean(
    preselectedPieceId && activePieces.some((p) => p.id === preselectedPieceId)
  )
  const invalidPreselection = Boolean(preselectedPieceId && !preselectedIsAvailable)

  const initialPiece =
    (preselectedIsAvailable ? activePieces.find((p) => p.id === preselectedPieceId) : activePieces[0]) ||
    null

  const [formData, setFormData] = useState({
    piece_id: initialPiece?.id || '',
    sale_price_override:
      initialPiece && Number(initialPiece.sale_price) > 0 ? String(initialPiece.sale_price) : '',
    customer_id: null,
    customer_name: '',
    customer_phone: '',
    customer_address: '',
    rent_date: todayStr,
    due_date: defaultDueStr,
    discount:
      kind === 'sale' && initialPiece && Number(initialPiece.sale_discount) > 0
        ? String(initialPiece.sale_discount)
        : '0',
    deposit_enabled: true,
    deposit_amount:
      initialPiece && Number(initialPiece.default_deposit) > 0
        ? String(initialPiece.default_deposit)
        : '0',
    notes: '',
    record_payment: false,
    payment_amount: '',
    payment_method: 'cash',
    payment_purpose: 'rent',
  })

  const [errors, setErrors] = useState({})
  const [customerMatches, setCustomerMatches] = useState([])
  const [lookupLoading, setLookupLoading] = useState(false)
  const lookupControllerRef = useRef(null)
  const prevKindRef = useRef(kind)

  // Sync valid piece selection & mode defaults when piece list or kind changes
  useEffect(() => {
    const kindChanged = prevKindRef.current !== kind
    prevKindRef.current = kind

    setFormData((prev) => {
      const stillValid = prev.piece_id && activePieces.some((p) => p.id === prev.piece_id)
      const nextPiece = stillValid
        ? activePieces.find((p) => p.id === prev.piece_id)
        : (preselectedPieceId && activePieces.find((p) => p.id === preselectedPieceId)) ||
          activePieces[0] ||
          null

      const nextId = nextPiece?.id || ''
      const changedPiece = nextId !== prev.piece_id
      return {
        ...prev,
        piece_id: nextId,
        sale_price_override:
          changedPiece || kindChanged || prev.sale_price_override === ''
            ? nextPiece && Number(nextPiece.sale_price) > 0
              ? String(nextPiece.sale_price)
              : ''
            : prev.sale_price_override,
        discount:
          changedPiece || kindChanged
            ? kind === 'sale' && nextPiece && Number(nextPiece.sale_discount) > 0
              ? String(nextPiece.sale_discount)
              : '0'
            : prev.discount,
        deposit_amount:
          (changedPiece || kindChanged) && nextPiece
            ? String(Number(nextPiece.default_deposit || 0))
            : prev.deposit_amount,
      }
    })
  }, [activePieces, kind, preselectedPieceId])

  // Notify parent when rental dates change validly so /api/pieces/available refreshes
  useEffect(() => {
    if (kind === 'rent' && formData.rent_date && formData.due_date && formData.due_date >= formData.rent_date) {
      onRentDatesChange?.(formData.rent_date, formData.due_date)
    }
  }, [kind, formData.rent_date, formData.due_date, onRentDatesChange])

  // Customer phone lookup (debounced)
  useEffect(() => {
    const digits = String(formData.customer_phone || '').replace(/\D/g, '')
    if (formData.customer_id || digits.length < 4) {
      setCustomerMatches([])
      return
    }

    const controller = new AbortController()
    lookupControllerRef.current = controller
    const timer = setTimeout(async () => {
      setLookupLoading(true)
      try {
        const list = await api.getCustomers({ search: digits, pageSize: 5, signal: controller.signal })
        if (!controller.signal.aborted) {
          setCustomerMatches(list)
        }
      } catch (err) {
        if (!isAbortError(err)) setCustomerMatches([])
      } finally {
        if (!controller.signal.aborted) setLookupLoading(false)
      }
    }, 280)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [formData.customer_phone, formData.customer_id])

  const selectedPiece = activePieces.find((p) => p.id === formData.piece_id) || null
  const isRental = kind === 'rent'

  const effectivePiecePrice = isRental
    ? Number(selectedPiece?.rent_price || 0)
    : Number(formData.sale_price_override || selectedPiece?.sale_price || 0)

  const missingPiecePrice = Boolean(selectedPiece && !(effectivePiecePrice > 0))

  const handlePieceChange = (e) => {
    const nextId = e.target.value
    const piece = activePieces.find((p) => p.id === nextId) || null
    setFormData((prev) => ({
      ...prev,
      piece_id: nextId,
      sale_price_override: piece && Number(piece.sale_price) > 0 ? String(piece.sale_price) : '',
      discount:
        kind === 'sale' && piece && Number(piece.sale_discount) > 0
          ? String(piece.sale_discount)
          : '0',
      deposit_amount: piece ? String(Number(piece.default_deposit || 0)) : '0',
    }))
    if (errors.piece_id || errors.sale_price_override) {
      setErrors((prev) => ({ ...prev, piece_id: '', sale_price_override: '' }))
    }
  }

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    const nextValue =
      name === 'customer_phone'
        ? sanitizePhoneInput(value)
        : type === 'checkbox'
          ? checked
          : value
    setFormData((prev) => {
      const next = { ...prev, [name]: nextValue }
      if (name === 'customer_name' || name === 'customer_phone' || name === 'customer_address') {
        next.customer_id = null
      }
      if (name === 'rent_date' && kind === 'rent' && next.due_date < nextValue) {
        next.due_date = nextValue
      }
      return next
    })
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }))
    }
  }

  const handleSelectMatchedCustomer = (cust) => {
    setFormData((prev) => ({
      ...prev,
      customer_id: cust.id,
      customer_name: cust.full_name || '',
      customer_phone: normalizeStoredPhone(cust.phone || ''),
      customer_address: cust.address || '',
    }))
    setCustomerMatches([])
    setErrors((prev) => ({ ...prev, customer_name: '', customer_phone: '' }))
  }

  const validate = () => {
    const newErrors = {}
    if (!formData.piece_id) {
      newErrors.piece_id = 'Please select a garment piece'
    } else if (isRental && !(Number(selectedPiece?.rent_price) > 0)) {
      newErrors.piece_id = 'Set the rent price first'
    } else if (!isRental && !(Number(formData.sale_price_override) > 0)) {
      newErrors.sale_price_override = 'Set the sale price first (must be above ₹0)'
    }

    if (!formData.customer_id) {
      if (!formData.customer_name.trim()) newErrors.customer_name = 'Customer name is required'
      if (!formData.customer_phone.trim()) {
        newErrors.customer_phone = 'Customer phone number is required'
      } else if (!/^\d{10}$/.test(formData.customer_phone.trim())) {
        newErrors.customer_phone = 'Enter a valid 10-digit phone number'
      }
    }

    if (!formData.rent_date) {
      newErrors.rent_date = isRental ? 'Pickup date is required' : 'Sale date is required'
    }
    if (isRental) {
      if (!formData.due_date) {
        newErrors.due_date = 'Due return date is required'
      } else if (formData.rent_date && formData.due_date < formData.rent_date) {
        newErrors.due_date = 'Due return date cannot be before pickup date'
      }
      if (formData.deposit_enabled && Number(formData.deposit_amount) < 0) {
        newErrors.deposit_amount = 'Deposit cannot be negative'
      }
    }
    if (Number(formData.discount) < 0) {
      newErrors.discount = 'Discount cannot be negative'
    }
    if (formData.record_payment) {
      const pmtAmt = parseFloat(formData.payment_amount)
      if (Number.isNaN(pmtAmt) || pmtAmt <= 0) {
        newErrors.payment_amount = 'Enter a payment amount greater than 0'
      }
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (isSubmitting) return
    if (!validate()) return

    const payments = []
    if (formData.record_payment && Number(formData.payment_amount) > 0) {
      payments.push({
        direction: 'in',
        purpose: isRental ? formData.payment_purpose : 'other',
        amount: parseFloat(formData.payment_amount),
        method: formData.payment_method,
        note: isRental ? 'Advance payment at booking' : 'Payment received at sale',
      })
    }

    const basePayload = {
      kind,
      ...(formData.customer_id
        ? { customer_id: formData.customer_id }
        : {
            customer_name: formData.customer_name.trim(),
            customer_phone: formData.customer_phone.trim(),
            customer_address: formData.customer_address.trim() || null,
          }),
      discount: formData.discount ? parseFloat(formData.discount) : 0,
      notes: formData.notes.trim() || null,
      payments,
    }

    if (isRental) {
      onSubmit({
        ...basePayload,
        items: [{ piece_id: formData.piece_id }],
        rent_date: formData.rent_date,
        due_date: formData.due_date,
        deposit_enabled: Boolean(formData.deposit_enabled),
        deposit_amount:
          formData.deposit_enabled && formData.deposit_amount !== ''
            ? parseFloat(formData.deposit_amount)
            : 0,
      })
    } else {
      onSubmit({
        ...basePayload,
        items: [
          {
            piece_id: formData.piece_id,
            price: parseFloat(formData.sale_price_override),
          },
        ],
        rent_date: formData.rent_date,
        due_date: formData.rent_date,
      })
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-3xl bg-surface rounded-xl border border-sand p-5 sm:p-8 shadow-sm space-y-6"
    >
      {/* Top Mode Switch: New Sale | New Rental (sliding pill) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-sand pb-4">
        <div
          role="tablist"
          aria-label="Transaction type"
          className="relative grid grid-cols-2 p-1 rounded-xl bg-ivory-soft border border-sand w-full sm:w-72"
        >
          <span
            aria-hidden="true"
            className="segment-thumb absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/2)] rounded-lg bg-gold shadow-xs"
            style={{ transform: `translateX(${isRental ? 100 : 0}%)` }}
          />
          {[
            { value: 'sale', label: 'New Sale' },
            { value: 'rent', label: 'New Rental' },
          ].map((tab) => {
            const active = kind === tab.value
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onKindChange?.(tab.value)
                  setErrors({})
                }}
                className={`relative z-10 py-2 min-h-[40px] text-xs sm:text-sm font-bold rounded-lg transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <Link
          to="/admin/bookings"
          className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-ink hover:text-maroon bg-ivory-soft border border-sand px-3.5 py-2 rounded-xl transition-colors min-h-[40px] self-start sm:self-auto"
        >
          <ArrowLeft className="w-4 h-4" /> Cancel
        </Link>
      </div>

      {/* Rental Dates (shown at top for Rentals so available pieces filter accurately for selected dates) */}
      <div className={`accordion-grid ${isRental ? 'is-open' : ''}`} aria-hidden={!isRental}>
        <div className="accordion-grid-inner">
          <div className="pb-4 border-b border-sand space-y-3">
            <h3 className="text-base font-bold text-ink flex items-center gap-2">
              <Calendar className="w-4 h-4 text-maroon" /> Rental Dates
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  Pickup Date <span className="text-maroon">*</span>
                </label>
                <input
                  type="date"
                  name="rent_date"
                  disabled={!isRental}
                  value={formData.rent_date}
                  onChange={handleChange}
                  className={`w-full px-3.5 py-3 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none bg-surface ${
                    errors.rent_date ? 'border-maroon' : 'border-sand'
                  }`}
                />
                {errors.rent_date && <p className="text-xs font-semibold text-maroon mt-1">{errors.rent_date}</p>}
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  Return Due Date <span className="text-maroon">*</span>
                </label>
                <input
                  type="date"
                  name="due_date"
                  disabled={!isRental}
                  min={formData.rent_date || todayStr}
                  value={formData.due_date}
                  onChange={handleChange}
                  className={`w-full px-3.5 py-3 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none bg-surface ${
                    errors.due_date ? 'border-maroon' : 'border-sand'
                  }`}
                />
                {errors.due_date && <p className="text-xs font-semibold text-maroon mt-1">{errors.due_date}</p>}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 1. GARMENT SELECTION SECTION */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="block text-sm font-bold text-ink">
            Select Garment Piece <span className="text-maroon">*</span>
          </label>
          {isRental && loadingRentPieces && (
            <span className="text-xs text-ink-muted inline-flex items-center gap-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-maroon" /> Checking dates...
            </span>
          )}
        </div>

        {invalidPreselection && (
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs sm:text-sm flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-700" />
            <span>
              The preselected garment piece is not currently available for {isRental ? 'rent' : 'sale'}. Please choose another piece below.
            </span>
          </div>
        )}

        {activePieces.length === 0 ? (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-sm flex items-center gap-3">
            <Shirt className="w-5 h-5 flex-shrink-0" />
            <span>
              No pieces currently available for {isRental ? 'rent on these dates' : 'sale'}.
            </span>
          </div>
        ) : (
          <select
            name="piece_id"
            value={formData.piece_id}
            onChange={handlePieceChange}
            className={`w-full px-3.5 py-3 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink font-medium focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none bg-surface ${
              errors.piece_id ? 'border-maroon' : 'border-sand'
            }`}
          >
            <option value="" disabled>
              -- Choose an available garment --
            </option>
            {activePieces.map((piece) => {
              const pVal = isRental ? Number(piece.rent_price || 0) : Number(piece.sale_price || 0)
              return (
                <option key={piece.id} value={piece.id}>
                  {piece.name} ({piece.category} - {piece.size}) —{' '}
                  {pVal > 0 ? `₹${pVal.toLocaleString('en-IN')}` : isRental ? 'Rent price not set' : 'Sale price not set'}
                </option>
              )
            })}
          </select>
        )}
        {errors.piece_id && <p className="text-xs font-semibold text-maroon">{errors.piece_id}</p>}

        {isRental && missingPiecePrice && selectedPiece && (
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-700" />
              <span className="font-semibold">Set the rent price in Inventory first</span>
            </div>
            <Link
              to={`/admin/inventory/${selectedPiece.id}`}
              className="text-xs font-bold text-maroon hover:underline"
            >
              Open in Inventory &rarr;
            </Link>
          </div>
        )}

        {selectedPiece && (
          <div className="p-3.5 bg-ivory rounded-xl border border-sand flex items-center justify-between gap-3 text-xs text-ink-muted">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-maroon-deep border border-sand flex items-center justify-center overflow-hidden flex-shrink-0">
                {selectedPiece.photo_url ? (
                  <img
                    src={photoUrl(selectedPiece.photo_url, 480)}
                    alt={selectedPiece.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <GarmentPlaceholder compact />
                )}
              </div>
              <div className="min-w-0">
                <span className="font-bold text-ink block text-sm sm:text-xs truncate">
                  {selectedPiece.name}
                </span>
                <span className="text-ink-muted">
                  {selectedPiece.category} • Size: {selectedPiece.size}
                </span>
              </div>
            </div>
            <div className="text-right flex-shrink-0">
              <span className="text-ink-muted block">{isRental ? 'Rent' : 'List Sale Price'}</span>
              {effectivePiecePrice > 0 ? (
                <span className="font-extrabold text-maroon text-sm">
                  ₹{effectivePiecePrice.toLocaleString('en-IN')}
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  Price not set
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mode-specific Pricing / Sale Date / Deposit Section */}
      {!isRental ? (
        <div className="pt-4 border-t border-sand grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Sale Price (₹) <span className="text-maroon">*</span>
            </label>
            <div className="relative">
              <IndianRupee className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                type="number"
                name="sale_price_override"
                inputMode="numeric"
                min="0"
                step="50"
                value={formData.sale_price_override}
                onChange={handleChange}
                placeholder="0"
                className={`w-full pl-9 pr-3.5 py-2.5 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none ${
                  errors.sale_price_override ? 'border-maroon' : 'border-sand'
                }`}
              />
            </div>
            {errors.sale_price_override && (
              <p className="text-xs font-semibold text-maroon mt-1">{errors.sale_price_override}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Discount (₹)</label>
            <input
              type="number"
              name="discount"
              inputMode="numeric"
              min="0"
              step="50"
              value={formData.discount}
              onChange={handleChange}
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
            />
            {errors.discount && <p className="text-xs font-semibold text-maroon mt-1">{errors.discount}</p>}
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Sale Date <span className="text-maroon">*</span>
            </label>
            <input
              type="date"
              name="rent_date"
              value={formData.rent_date}
              onChange={handleChange}
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none bg-surface"
            />
          </div>
        </div>
      ) : (
        <div className="pt-4 border-t border-sand grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-sand bg-ivory/60 space-y-2.5">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-sm font-semibold text-ink">Refundable Deposit</span>
              <input
                type="checkbox"
                name="deposit_enabled"
                checked={formData.deposit_enabled}
                onChange={handleChange}
                className="w-4 h-4 accent-maroon rounded cursor-pointer"
              />
            </label>
            {formData.deposit_enabled && (
              <div>
                <label className="block text-xs text-ink-muted mb-1">Deposit Amount (₹)</label>
                <input
                  type="number"
                  name="deposit_amount"
                  inputMode="numeric"
                  min="0"
                  step="50"
                  value={formData.deposit_amount}
                  onChange={handleChange}
                  className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-sand bg-surface text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
                />
                {errors.deposit_amount && (
                  <p className="text-xs font-semibold text-maroon mt-1">{errors.deposit_amount}</p>
                )}
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl border border-sand bg-ivory/60 space-y-2">
            <label className="block text-sm font-semibold text-ink">Discount (₹)</label>
            <input
              type="number"
              name="discount"
              inputMode="numeric"
              min="0"
              step="50"
              value={formData.discount}
              onChange={handleChange}
              className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-sand bg-surface text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
            />
            {errors.discount && <p className="text-xs font-semibold text-maroon mt-1">{errors.discount}</p>}
          </div>
        </div>
      )}

      {/* 2. CUSTOMER DETAILS SECTION WITH PHONE LOOKUP */}
      <div className="pt-4 border-t border-sand space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <User className="w-4 h-4 text-maroon" /> Customer Information
          </h3>
          {formData.customer_id && (
            <button
              type="button"
              onClick={() =>
                setFormData((prev) => ({
                  ...prev,
                  customer_id: null,
                  customer_name: '',
                  customer_phone: '',
                  customer_address: '',
                }))
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full cursor-pointer"
            >
              <Check className="w-3 h-3" /> Existing customer linked · Clear <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Phone Number <span className="text-maroon">*</span>
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                type="tel"
                name="customer_phone"
                autoComplete="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="\d{10}"
                value={formData.customer_phone}
                onChange={handleChange}
                placeholder="Type 10-digit phone to lookup or add"
                className={`w-full pl-10 pr-4 py-3 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none ${
                  errors.customer_phone ? 'border-maroon' : 'border-sand'
                }`}
              />
            </div>
            {lookupLoading && (
              <p className="text-[11px] text-ink-muted mt-1">Searching saved customers...</p>
            )}
            {customerMatches.length > 0 && (
              <div className="mt-1.5 rounded-xl border border-sand bg-ivory divide-y divide-sand shadow-xs">
                {customerMatches.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectMatchedCustomer(c)}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-maroon-light/60 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="font-semibold text-ink">{c.full_name}</span>
                    <span className="text-ink-muted">{c.phone}</span>
                  </button>
                ))}
              </div>
            )}
            {errors.customer_phone && (
              <p className="text-xs font-semibold text-maroon mt-1">{errors.customer_phone}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Customer Full Name <span className="text-maroon">*</span>
            </label>
            <input
              type="text"
              name="customer_name"
              autoComplete="name"
              value={formData.customer_name}
              onChange={handleChange}
              placeholder="e.g. Rajesh Patel"
              className={`w-full px-3.5 py-3 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none ${
                errors.customer_name ? 'border-maroon' : 'border-sand'
              }`}
            />
            {errors.customer_name && (
              <p className="text-xs font-semibold text-maroon mt-1">{errors.customer_name}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-ink mb-1">
            Customer Address (Optional)
          </label>
          <div className="relative">
            <MapPin className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              name="customer_address"
              autoComplete="street-address"
              value={formData.customer_address}
              onChange={handleChange}
              placeholder="Street address, area, city..."
              className="w-full pl-10 pr-4 py-3 min-h-[44px] rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 3. NOTES & OPTIONAL PAYMENT RECEIVED */}
      <div className="pt-4 border-t border-sand space-y-4">
        <div>
          <label className="block text-sm font-semibold text-ink mb-1">Notes (Optional)</label>
          <textarea
            name="notes"
            rows={2}
            value={formData.notes}
            onChange={handleChange}
            placeholder={
              isRental
                ? 'Alteration notes, fitting time, or special instructions...'
                : 'Order or billing notes...'
            }
            className="w-full px-3.5 py-2.5 rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
          />
        </div>

        <div className="p-4 rounded-xl border border-sand bg-ivory/60 space-y-3">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm font-semibold text-ink">
              {isRental ? 'Record advance payment now (optional)' : 'Record payment received now (optional)'}
            </span>
            <input
              type="checkbox"
              name="record_payment"
              checked={formData.record_payment}
              onChange={handleChange}
              className="w-4 h-4 accent-maroon rounded cursor-pointer"
            />
          </label>
          {formData.record_payment && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-xs text-ink-muted mb-1">Amount (₹)</label>
                <input
                  type="number"
                  name="payment_amount"
                  inputMode="numeric"
                  min="1"
                  value={formData.payment_amount}
                  onChange={handleChange}
                  placeholder="0"
                  className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-sand bg-surface text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
                />
                {errors.payment_amount && (
                  <p className="text-xs font-semibold text-maroon mt-1">{errors.payment_amount}</p>
                )}
              </div>
              <div>
                <label className="block text-xs text-ink-muted mb-1">Method</label>
                <select
                  name="payment_method"
                  value={formData.payment_method}
                  onChange={handleChange}
                  className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-sand bg-surface text-base lg:text-sm text-ink"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>
              {isRental && (
                <div>
                  <label className="block text-xs text-ink-muted mb-1">Purpose</label>
                  <select
                    name="payment_purpose"
                    value={formData.payment_purpose}
                    onChange={handleChange}
                    className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-sand bg-surface text-base lg:text-sm text-ink"
                  >
                    <option value="rent">Rent</option>
                    <option value="deposit">Security Deposit</option>
                  </select>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* SUBMIT BUTTON */}
      <div className="pt-4 border-t border-sand flex flex-col-reverse sm:flex-row justify-end gap-3">
        <Link
          to="/admin/bookings"
          className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-3 rounded-xl border border-sand text-sm font-semibold text-ink hover:bg-ivory-soft transition-colors min-h-[44px]"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={isSubmitting || activePieces.length === 0 || (isRental && missingPiecePrice)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-maroon hover:bg-maroon-hover text-white font-semibold text-sm transition-colors shadow-sm disabled:opacity-50 min-h-[44px] cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {isRental ? 'Recording Rental...' : 'Recording Sale...'}
            </>
          ) : isRental ? (
            'Confirm & Record Rental'
          ) : (
            'Confirm & Record Sale'
          )}
        </button>
      </div>
    </form>
  )
}
