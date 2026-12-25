import React, { useEffect, useState, useRef, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import BookingForm from '../components/bookings/BookingForm'
import { api } from '../lib/api'
import { addDaysLocalIST, todayLocalIST } from '../lib/dates'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import { RefreshCw, AlertCircle } from 'lucide-react'

export default function BookingsNewPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialKind = searchParams.get('kind') === 'rent' ? 'rent' : 'sale'
  const preselectedPieceId = searchParams.get('piece_id')

  const [kind, setKind] = useState(initialKind)
  const [salePieces, setSalePieces] = useState([])
  const [rentPieces, setRentPieces] = useState([])
  const [shopSettings, setShopSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingRentPieces, setLoadingRentPieces] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const isSubmittingRef = useRef(false)
  const rentControllerRef = useRef(null)
  const lastRentDatesRef = useRef(null)

  const handleKindChange = (nextKind) => {
    setKind(nextKind)
    setError(null)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('kind', nextKind)
    setSearchParams(nextParams, { replace: true })
  }

  useEffect(() => {
    const controller = new AbortController()
    async function loadInitial() {
      setLoading(true)
      setError(null)
      try {
        const todayStr = todayLocalIST()
        const [sales, settings] = await Promise.all([
          api.getAvailableSalePieces({ signal: controller.signal }),
          api.getShopSettings({ signal: controller.signal }).catch(() => null),
        ])
        if (controller.signal.aborted) return
        setSalePieces(sales)
        setShopSettings(settings)

        const days = Math.max(1, Number(settings?.default_rental_days || 3))
        const initialDue = addDaysLocalIST(days)
        lastRentDatesRef.current = { from: todayStr, to: initialDue }
        const rentals = await api.getAvailablePieces({
          from: todayStr,
          to: initialDue,
          signal: controller.signal,
        })
        if (!controller.signal.aborted) {
          setRentPieces(rentals)
        }
      } catch (err) {
        if (isAbortError(err)) return
        console.error('Error loading pieces for new transaction:', err)
        setError(formatErrorMessage(err, 'Failed to load available inventory pieces.'))
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }
    loadInitial()
    return () => {
      controller.abort()
      if (rentControllerRef.current) rentControllerRef.current.abort()
    }
  }, [])

  useFocusAndSyncRefresh(
    () => {
      api
        .getAvailableSalePieces()
        .then((sales) => setSalePieces(sales))
        .catch(() => {})
      if (lastRentDatesRef.current) {
        api
          .getAvailablePieces(lastRentDatesRef.current)
          .then((list) => setRentPieces(list))
          .catch(() => {})
      }
    },
    { pause: isSubmitting }
  )

  const handleRentDatesChange = useCallback(async (from, to) => {
    if (!from || !to || to < from) return
    lastRentDatesRef.current = { from, to }
    if (rentControllerRef.current) rentControllerRef.current.abort()
    const controller = new AbortController()
    rentControllerRef.current = controller
    setLoadingRentPieces(true)
    try {
      const list = await api.getAvailablePieces({ from, to, signal: controller.signal })
      if (!controller.signal.aborted) {
        setRentPieces(list)
      }
    } catch (err) {
      if (!isAbortError(err)) {
        console.error('Error refreshing rental availability:', err)
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoadingRentPieces(false)
      }
    }
  }, [])

  const handleSubmit = async (formData) => {
    if (isSubmittingRef.current) return
    isSubmittingRef.current = true
    setIsSubmitting(true)
    setError(null)

    try {
      const created = await api.createBooking(formData)
      toast.success(
        formData.kind === 'rent' ? 'Rental booking created.' : 'Sale order recorded.'
      )
      navigate(`/admin/bookings/${created.id}`)
    } catch (err) {
      console.error('Failed to create transaction:', err)
      const msg = formatErrorMessage(
        err,
        formData.kind === 'rent' ? 'Failed to record rental.' : 'Failed to record sale.'
      )
      setError(msg)
      toast.error(msg)
      if (err.status === 409) {
        try {
          const [refreshedSale, refreshedRent] = await Promise.all([
            api.getAvailableSalePieces(),
            api.getAvailablePieces(
              formData.kind === 'rent' && formData.rent_date && formData.due_date
                ? { from: formData.rent_date, to: formData.due_date }
                : {}
            ),
          ])
          setSalePieces(refreshedSale)
          setRentPieces(refreshedRent)
        } catch (refreshErr) {
          console.error('Failed to refresh available pieces:', refreshErr)
        }
      }
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink tracking-tight">
          {kind === 'rent' ? 'New Rental Booking' : 'New Sale Order'}
        </h1>
        <p className="text-sm text-ink-muted">
          {kind === 'rent'
            ? 'Reserve or hand over a piece for rental with refundable security deposit tracking.'
            : 'Record a customer purchase, update stock, and generate a sale invoice.'}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="max-w-3xl bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium"
        >
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center">
          <RefreshCw className="w-8 h-8 animate-spin text-brown mx-auto mb-3" />
          <p className="text-sm font-medium text-ink-muted">Loading available inventory pieces...</p>
        </div>
      ) : (
        <BookingForm
          kind={kind}
          onKindChange={handleKindChange}
          salePieces={salePieces}
          rentPieces={rentPieces}
          loadingRentPieces={loadingRentPieces}
          onRentDatesChange={handleRentDatesChange}
          shopSettings={shopSettings}
          preselectedPieceId={preselectedPieceId}
          onSubmit={handleSubmit}
          isSubmitting={isSubmitting}
        />
      )}
    </div>
  )
}
