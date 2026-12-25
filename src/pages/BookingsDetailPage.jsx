import React, { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, Link, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  User,
  Phone,
  MapPin,
  RefreshCw,
  AlertCircle,
  FileText,
  Download,
  ExternalLink,
  Calendar,
  AlertTriangle,
  PackageCheck,
  RotateCcw,
  Ban,
  IndianRupee,
  Loader2,
} from 'lucide-react'
import { api, photoUrl } from '../lib/api'
import { formatDateIST, formatDateTimeIST } from '../lib/dates'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import BookingStatusBadge, { TransactionKindBadge } from '../components/bookings/BookingStatusBadge'
import GarmentPlaceholder from '../components/inventory/GarmentPlaceholder'
import AnimatedTick from '../components/ui/AnimatedTick'
import { DetailPageSkeleton } from '../components/ui/Skeleton'
import { computeInvoiceTotals } from '../lib/invoiceTotals'

export default function BookingsDetailPage() {
  const { id } = useParams()
  const location = useLocation()
  const toast = useToast()
  const [booking, setBooking] = useState(null)
  const [shopSettings, setShopSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const [invoice, setInvoice] = useState(null)
  const [loadingInvoice, setLoadingInvoice] = useState(true)
  const [generatingInvoice, setGeneratingInvoice] = useState(false)
  const [invoiceBlockedMsg, setInvoiceBlockedMsg] = useState(null)
  const [fallbackPdfUrl, setFallbackPdfUrl] = useState(null)
  const invoiceActionRef = useRef(false)
  const fallbackUrlRef = useRef(null)

  // Lifecycle & payment action state
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState(null)
  const actionBusyRef = useRef(false)
  const [recentSuccessLabel, setRecentSuccessLabel] = useState(() =>
    location.state?.justSaved === 'bill' ? 'Bill saved' : null
  )
  const successTimerRef = useRef(0)

  const flashSuccessTick = useCallback((label) => {
    if (successTimerRef.current) window.clearTimeout(successTimerRef.current)
    setRecentSuccessLabel(label)
    successTimerRef.current = window.setTimeout(() => {
      setRecentSuccessLabel(null)
    }, 5000)
  }, [])

  useEffect(() => {
    if (location.state?.justSaved === 'bill') {
      flashSuccessTick('Bill saved')
    }
    return () => {
      if (successTimerRef.current) window.clearTimeout(successTimerRef.current)
    }
  }, [location.state?.justSaved, flashSuccessTick])

  // Cancel confirmation state
  const [showCancelPanel, setShowCancelPanel] = useState(false)
  const [cancelReason, setCancelReason] = useState('')

  // Return panel state (rentals)
  const [showReturnPanel, setShowReturnPanel] = useState(false)
  const [returnItems, setReturnItems] = useState([])
  const [lateFeeOverride, setLateFeeOverride] = useState('')
  const [depositRefundAmount, setDepositRefundAmount] = useState('0')
  const [depositRefundMethod, setDepositRefundMethod] = useState('cash')
  const [sendToCleaning, setSendToCleaning] = useState(false)

  // Add payment state
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [paymentDirection, setPaymentDirection] = useState('in')
  const [paymentPurpose, setPaymentPurpose] = useState('rent')
  const [paymentNote, setPaymentNote] = useState('')

  useEffect(() => {
    return () => {
      if (fallbackUrlRef.current) {
        URL.revokeObjectURL(fallbackUrlRef.current)
      }
    }
  }, [])

  const syncReturnDefaults = useCallback((b, settings) => {
    if (!b || (b.kind !== 'rent' && b.kind !== 'mixed')) return
    const items = (Array.isArray(b.items) ? b.items : []).filter(
      (it) => (it.item_kind || 'rent') !== 'sale' && it.status === 'picked_up'
    )
    setReturnItems(
      items.map((it) => ({
        piece_id: it.piece_id,
        name: it.piece?.name || 'Garment',
        condition_on_return: it.condition_on_return || '',
        damage_note: it.damage_note || '',
        damage_charge: String(Number(it.damage_charge || 0)),
      }))
    )
    const existingLateFee = Number(b.late_fee_charged || 0)
    const overdueDays = Number(b.financials?.overdue_days || 0)
    const grace = Number(settings?.late_fee_grace_days || 0)
    const perDay = Number(b.late_fee_per_day ?? settings?.late_fee_per_day ?? 0)
    const estLateFee =
      existingLateFee > 0 ? existingLateFee : Math.max(0, overdueDays - grace) * perDay
    const heldDeposit = Number(b.financials?.deposit_held || 0)
    const suggestedRefund = Math.max(0, heldDeposit - Math.max(0, estLateFee - existingLateFee))
    setLateFeeOverride(String(Number(estLateFee.toFixed(2))))
    setDepositRefundAmount(String(Number(suggestedRefund.toFixed(2))))
  }, [])

  const loadAll = useCallback(async (signal, { silent = false } = {}) => {
    if (!silent) {
      setLoading(true)
      setLoadingInvoice(true)
    }
    setError(null)
    try {
      const [data, inv, settings] = await Promise.all([
        api.getBookingById(id, { signal }),
        api.getInvoiceByBookingId(id, { signal }).catch((err) => {
          if (isAbortError(err)) throw err
          return null
        }),
        api.getShopSettings({ signal }).catch(() => null),
      ])
      if (signal?.aborted) return
      setBooking(data)
      setInvoice(inv)
      setShopSettings(settings)
      setPaymentPurpose(data?.kind === 'rent' || data?.kind === 'mixed' ? 'rent' : 'other')
      if (!silent) {
        syncReturnDefaults(data, settings)
      }
    } catch (err) {
      if (isAbortError(err)) return
      console.error('Error fetching transaction details:', err)
      setError(formatErrorMessage(err, 'Transaction not found or failed to load.'))
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
        setLoadingInvoice(false)
      }
    }
  }, [id, syncReturnDefaults])

  useEffect(() => {
    const controller = new AbortController()
    if (id) loadAll(controller.signal)
    return () => controller.abort()
  }, [id, loadAll])

  useFocusAndSyncRefresh(
    () => {
      if (id) loadAll(undefined, { silent: true })
    },
    {
      enabled: Boolean(id),
      pause: showReturnPanel || showCancelPanel || generatingInvoice || actionBusy || Boolean(paymentAmount),
    }
  )

  const handleInvoiceAction = async () => {
    if (!booking || invoiceActionRef.current) return
    invoiceActionRef.current = true
    setGeneratingInvoice(true)
    setInvoiceBlockedMsg(null)
    if (fallbackUrlRef.current) {
      URL.revokeObjectURL(fallbackUrlRef.current)
      fallbackUrlRef.current = null
      setFallbackPdfUrl(null)
    }

    try {
      let activeInvoice = invoice
      let createdNow = false
      if (!activeInvoice?.invoice_number) {
        activeInvoice = await api.createInvoice({ booking_id: booking.id })
        setInvoice(activeInvoice)
        createdNow = true
      }

      const { generateInvoicePdf } = await import('../lib/generateInvoicePdf')
      const result = await generateInvoicePdf(booking, activeInvoice)
      if (result?.blocked) {
        if (result.blobUrl) {
          fallbackUrlRef.current = result.blobUrl
          setFallbackPdfUrl({
            url: result.blobUrl,
            filename: result.filename || `${activeInvoice.invoice_number}.pdf`,
          })
        }
        const blockedMessage = createdNow
          ? 'Invoice created, but automatic download was blocked. Use the link below.'
          : 'Automatic PDF download was blocked. Use the link below.'
        setInvoiceBlockedMsg(blockedMessage)
        toast.warning(blockedMessage)
      } else if (result?.fallbackOpened) {
        toast.success(
          createdNow
            ? `Invoice ${activeInvoice.invoice_number} generated and opened in a new tab.`
            : `Invoice ${activeInvoice.invoice_number} opened in a new tab.`
        )
      } else {
        toast.success(
          createdNow
            ? `Invoice ${activeInvoice.invoice_number} generated and downloaded.`
            : `Invoice ${activeInvoice.invoice_number} downloaded.`
        )
      }
    } catch (err) {
      console.error('Failed to generate/download invoice:', err)
      toast.error(formatErrorMessage(err, 'Failed to generate invoice. Please try again.'))
    } finally {
      invoiceActionRef.current = false
      setGeneratingInvoice(false)
    }
  }

  const handlePickup = async () => {
    if (!booking || actionBusyRef.current) return
    actionBusyRef.current = true
    setActionBusy(true)
    setActionError(null)
    try {
      await api.pickupBooking(booking.id)
      await loadAll(undefined, { silent: true })
      flashSuccessTick('Marked picked up')
      toast.success('Rental marked as picked up and active.')
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to mark rental as picked up.')
      setActionError(msg)
      toast.error(msg)
    } finally {
      actionBusyRef.current = false
      setActionBusy(false)
    }
  }

  const handleReturnSubmit = async (e) => {
    e.preventDefault()
    if (!booking || actionBusyRef.current) return
    if (returnItems.length === 0) {
      setActionError('All rental items have already been returned.')
      return
    }
    const depositHeld = Number(booking.financials?.deposit_held || 0)
    const refundVal = Number(depositRefundAmount || 0)
    if (refundVal < 0 || refundVal > depositHeld + 0.001) {
      const msg = `Deposit refund cannot exceed held deposit (₹${depositHeld.toLocaleString('en-IN')}).`
      setActionError(msg)
      toast.error(msg)
      return
    }
    actionBusyRef.current = true
    setActionBusy(true)
    setActionError(null)
    try {
      await api.returnBooking(booking.id, {
        items: returnItems.map((it) => ({
          piece_id: it.piece_id,
          condition_on_return: it.condition_on_return.trim() || null,
          damage_note: it.damage_note.trim() || null,
          damage_charge: Number(it.damage_charge || 0),
        })),
        late_fee_override: lateFeeOverride !== '' ? Number(lateFeeOverride) : null,
        deposit_refund_amount: Number(refundVal.toFixed(2)),
        deposit_refund_method: depositRefundMethod,
        send_to_cleaning: sendToCleaning,
      })
      await loadAll(undefined, { silent: true })
      setShowReturnPanel(false)
      flashSuccessTick('Return saved')
      toast.success('Rental return recorded and piece stock updated.')
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to record return.')
      setActionError(msg)
      toast.error(msg)
    } finally {
      actionBusyRef.current = false
      setActionBusy(false)
    }
  }

  const handleCancelSubmit = async (e) => {
    e.preventDefault()
    if (!booking || actionBusyRef.current) return
    actionBusyRef.current = true
    setActionBusy(true)
    setActionError(null)
    try {
      await api.cancelBooking(booking.id, cancelReason.trim() || null)
      await loadAll(undefined, { silent: true })
      setShowCancelPanel(false)
      setCancelReason('')
      flashSuccessTick('Cancelled')
      toast.success(
        booking.kind === 'sale'
          ? 'Sale cancelled and garment piece returned to stock.'
          : 'Rental reservation cancelled.'
      )
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to cancel transaction.')
      setActionError(msg)
      toast.error(msg)
    } finally {
      actionBusyRef.current = false
      setActionBusy(false)
    }
  }

  const handleAddPayment = async (e) => {
    e.preventDefault()
    if (!booking || actionBusyRef.current) return
    const amt = parseFloat(paymentAmount)
    if (Number.isNaN(amt) || amt <= 0) {
      const msg = 'Enter a payment amount greater than ₹0.'
      setActionError(msg)
      toast.warning(msg)
      return
    }
    actionBusyRef.current = true
    setActionBusy(true)
    setActionError(null)
    try {
      await api.addBookingPayment(booking.id, {
        direction:
          booking.kind === 'rent' || booking.kind === 'mixed' ? paymentDirection : 'in',
        purpose: booking.kind === 'rent' || booking.kind === 'mixed' ? paymentPurpose : 'other',
        amount: amt,
        method: paymentMethod,
        note: paymentNote.trim() || null,
      })
      await loadAll(undefined, { silent: true })
      setPaymentAmount('')
      setPaymentNote('')
      flashSuccessTick('Payment saved')
      toast.success('Payment recorded.')
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to record payment.')
      setActionError(msg)
      toast.error(msg)
    } finally {
      actionBusyRef.current = false
      setActionBusy(false)
    }
  }

  if (loading) {
    return <DetailPageSkeleton />
  }

  if (error || !booking) {
    return (
      <div className="space-y-6 max-w-xl mx-auto mt-8">
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error || 'Transaction not found'}</span>
        </div>
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold text-ink hover:text-brown"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Sales &amp; Rentals
        </Link>
      </div>
    )
  }

  const isRental = booking.kind === 'rent' || booking.kind === 'mixed'
  const isMixed = booking.kind === 'mixed'
  const financials = booking.financials || {}
  const overdueDays = Number(financials.overdue_days || 0)
  const items = Array.isArray(booking.items) && booking.items.length > 0
    ? booking.items
    : booking.piece
      ? [{ id: booking.piece.id, piece_id: booking.piece.id, rent_price: booking.piece.rent_price, piece: booking.piece }]
      : []

  const {
    subtotal,
    discount,
    lateFee,
    damageCharge,
    depositAmount,
    netCharges,
  } = computeInvoiceTotals(booking, invoice)

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-ink-muted hover:text-brown transition-colors self-start"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Sales &amp; Rentals
        </Link>
        <div className="flex flex-wrap items-center gap-2.5 justify-end">
          <button
            onClick={handleInvoiceAction}
            disabled={generatingInvoice || loadingInvoice}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] bg-surface hover:bg-beige/40 border border-beige text-ink font-semibold text-xs sm:text-sm rounded-xl shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            {generatingInvoice ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-brown" />
                <span>Generating...</span>
              </>
            ) : invoice?.invoice_number ? (
              <>
                <Download className="w-4 h-4 text-brown" />
                <span>Download Invoice ({invoice.invoice_number})</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4 text-brown" />
                <span>{isRental ? 'Generate Rental Invoice' : 'Generate Sale Invoice'}</span>
              </>
            )}
          </button>

          {recentSuccessLabel && (
            <AnimatedTick size={18} variant="pill" label={recentSuccessLabel} />
          )}
          <TransactionKindBadge kind={booking.kind} />
          <BookingStatusBadge kind={booking.kind} status={booking.status} overdueDays={overdueDays} />
        </div>
      </div>

      {/* Overdue Alert Banner (Rentals) */}
      {actionError && (
        <div role="alert" className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span className="flex-1">{actionError}</span>
        </div>
      )}

      {isRental && booking.status === 'active' && overdueDays > 0 && (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm">
          <AlertTriangle className="w-5 h-5 text-brown flex-shrink-0" />
          <div>
            <strong className="font-bold text-ink">Rental Overdue by {overdueDays} {overdueDays === 1 ? 'day' : 'days'}</strong>
            <span className="block text-xs text-ink-muted mt-0.5">
              Due return date was {booking.due_date}. Record return or contact the customer.
            </span>
          </div>
        </div>
      )}

      {fallbackPdfUrl && (
        <div role="alert" className="bg-beige/60 border border-tan text-ink p-4 rounded-xl space-y-2.5 text-sm">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-ink" />
            <span>{invoiceBlockedMsg || 'Automatic PDF download was blocked. Use the link below.'}</span>
          </div>
          <div className="pl-8 flex flex-wrap gap-2">
            <a
              href={fallbackPdfUrl.url}
              download={fallbackPdfUrl.filename}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-beige/60 hover:bg-beige/60 text-ink font-semibold text-xs"
            >
              <Download className="w-3.5 h-3.5" /> Save PDF
            </a>
            <a
              href={fallbackPdfUrl.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-tan bg-white hover:bg-beige/60 text-ink font-semibold text-xs"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open in new tab
            </a>
          </div>
        </div>
      )}

      {/* Lifecycle Action Buttons */}
      {((isRental && (booking.status === 'reserved' || booking.status === 'active')) ||
        (!isRental && booking.status === 'completed')) && (
        <div className="bg-surface rounded-xl border border-beige p-4 flex flex-wrap items-center gap-3">
          {isRental && booking.status === 'reserved' && (
            <>
              <button
                type="button"
                onClick={handlePickup}
                disabled={actionBusy}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {actionBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PackageCheck className="w-4 h-4" />}
                {actionBusy ? 'Saving...' : 'Mark Picked Up'}
              </button>
              <button
                type="button"
                onClick={() => setShowCancelPanel((v) => !v)}
                disabled={actionBusy}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-brown/40 bg-beige/40 hover:bg-beige/60 text-ink text-sm font-semibold cursor-pointer"
              >
                <Ban className="w-4 h-4 text-brown" /> Cancel Reservation
              </button>
            </>
          )}

          {isRental && booking.status === 'active' && (
            <button
              type="button"
              onClick={() => setShowReturnPanel((v) => !v)}
              disabled={actionBusy}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-sm font-semibold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {showReturnPanel ? 'Hide Return Form' : 'Record Return'}
            </button>
          )}

          {!isRental && booking.status === 'completed' && (
            <button
              type="button"
              onClick={() => setShowCancelPanel((v) => !v)}
              disabled={actionBusy}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-brown/40 bg-beige/40 hover:bg-beige/60 text-ink text-sm font-semibold cursor-pointer"
            >
              <Ban className="w-4 h-4 text-brown" /> Cancel Sale
            </button>
          )}
        </div>
      )}

      {/* Cancel Confirmation Panel */}
      {showCancelPanel && (
        <form
          onSubmit={handleCancelSubmit}
          className="bg-beige/40 border border-brown/35 rounded-xl p-5 space-y-3"
        >
          <h3 className="font-bold text-ink text-base">
            {isRental ? 'Confirm Rental Cancellation' : 'Confirm Sale Cancellation'}
          </h3>
          <p className="text-xs sm:text-sm text-ink-muted">
            {isRental
              ? 'This will release the reserved dates so other customers can book this garment.'
              : 'Cancelling this sale marks the order as cancelled and returns the piece back to available stock.'}
          </p>
          <input
            type="text"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Reason for cancellation (optional)"
            className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
          />
          <div className="flex flex-wrap gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowCancelPanel(false)}
              className="px-4 py-2 min-h-[44px] rounded-xl border border-beige bg-surface text-ink text-xs font-semibold cursor-pointer"
            >
              Keep Order
            </button>
            <button
              type="submit"
              disabled={actionBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {actionBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {actionBusy ? 'Cancelling...' : isRental ? 'Confirm Cancel Rental' : 'Confirm Cancel Sale'}
            </button>
          </div>
        </form>
      )}

      {/* Rental Return Panel */}
      {isRental && booking.status === 'active' && showReturnPanel && (
        <form
          onSubmit={handleReturnSubmit}
          className="bg-surface border border-tan/50 rounded-xl p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="border-b border-beige pb-3">
            <h2 className="font-display text-xl font-bold text-ink">Record Rental Return</h2>
            <p className="text-xs text-ink-muted">
              Check garment condition, record any damage or late fee, and settle security deposit refund.
            </p>
          </div>

          <div className="space-y-4">
            {returnItems.map((it, idx) => (
              <div key={it.piece_id} className="p-4 rounded-xl bg-cream border border-beige space-y-3">
                <div className="font-bold text-sm text-ink">{it.name}</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Return Condition</label>
                    <input
                      type="text"
                      value={it.condition_on_return}
                      onChange={(e) => {
                        const val = e.target.value
                        setReturnItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, condition_on_return: val } : row))
                        )
                      }}
                      placeholder="e.g. Good / minor stain"
                      className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-beige bg-surface text-base lg:text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Damage Charge (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={it.damage_charge}
                      onChange={(e) => {
                        const val = e.target.value
                        setReturnItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, damage_charge: val } : row))
                        )
                      }}
                      className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-beige bg-surface text-base lg:text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Damage Note</label>
                    <input
                      type="text"
                      value={it.damage_note}
                      onChange={(e) => {
                        const val = e.target.value
                        setReturnItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, damage_note: val } : row))
                        )
                      }}
                      placeholder="Optional note"
                      className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-beige bg-surface text-base lg:text-xs text-ink"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Late Fee (₹) {overdueDays > 0 ? `(${overdueDays}d overdue)` : ''}
              </label>
              <input
                type="number"
                min="0"
                step="50"
                value={lateFeeOverride}
                onChange={(e) => setLateFeeOverride(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Deposit Refund Amount (₹)
              </label>
              <input
                type="number"
                min="0"
                step="50"
                value={depositRefundAmount}
                onChange={(e) => setDepositRefundAmount(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
              />
              <span className="text-[11px] text-ink-muted">
                Held deposit: ₹{Number(financials.deposit_held || 0).toLocaleString('en-IN')}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Refund Method</label>
              <select
                value={depositRefundMethod}
                onChange={(e) => setDepositRefundMethod(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={sendToCleaning}
              onChange={(e) => setSendToCleaning(e.target.checked)}
              className="w-4 h-4 accent-brown rounded cursor-pointer"
            />
            <span>Send returned piece(s) to In Cleaning</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-beige">
            <button
              type="button"
              onClick={() => setShowReturnPanel(false)}
              className="px-4 py-2.5 min-h-[44px] rounded-xl border border-beige text-ink text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionBusy}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {actionBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              {actionBusy ? 'Saving Return...' : 'Complete Return'}
            </button>
          </div>
        </form>
      )}

      {/* Main Summary Card */}
      <div className="bg-surface rounded-xl border border-beige p-5 sm:p-8 shadow-sm space-y-6">
        <div className="border-b border-beige pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">
              {isMixed ? 'Sale & Rental Bill' : isRental ? 'Rental Summary' : 'Sale Summary'} ({booking.booking_no})
            </h1>
            <p className="text-xs text-ink-muted mt-0.5 break-all">ID: {booking.id}</p>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-xs text-ink-muted font-medium block">
              Created: {formatDateIST(booking.created_at)}
            </span>
            {invoice?.invoice_number && (
              <span className="text-xs font-semibold text-brown block mt-0.5">
                Invoice: {invoice.invoice_number}
              </span>
            )}
          </div>
        </div>

        {/* Customer Section */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-brown" /> Customer Details
          </h3>
          <div className="bg-cream p-4 rounded-xl space-y-2 border border-beige">
            <div className="font-bold text-ink text-base">{booking.customer_name}</div>
            <div className="text-xs text-ink-muted flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-ink-muted" />
              <span>{booking.customer_phone}</span>
            </div>
            {booking.customer_address && (
              <div className="text-xs text-ink-muted flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-ink-muted" />
                <span>{booking.customer_address}</span>
              </div>
            )}
          </div>
        </div>

        {/* Garment Items Section */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            {isMixed ? 'Garment Pieces (Rent & Buy)' : isRental ? 'Rented Garment Pieces' : 'Sold Garment Pieces'}
          </h3>
          <div className="space-y-2.5">
            {items.map((item) => {
              const p = item.piece || booking.piece || {}
              const itemKind = item.item_kind || (booking.kind === 'sale' || item.status === 'sold' ? 'sale' : 'rent')
              return (
                <div
                  key={item.id || item.piece_id}
                  className="bg-cream p-4 rounded-xl flex items-center justify-between gap-3 border border-beige"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-lg bg-beige/40 overflow-hidden flex items-center justify-center flex-shrink-0 border border-beige">
                      {p.photo_url ? (
                        <img
                          src={photoUrl(p.photo_url, 480)}
                          alt={p.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <GarmentPlaceholder compact />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/admin/inventory/${p.id}`}
                          className="font-bold text-ink hover:text-brown transition-colors truncate"
                        >
                          {p.name || 'Unknown Piece'}
                        </Link>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            itemKind === 'sale'
                              ? 'bg-cream text-brown border-tan'
                              : 'bg-beige text-ink border-tan/50'
                          }`}
                        >
                          {itemKind === 'sale' ? 'Buy' : 'Rent'}
                        </span>
                      </div>
                      <div className="text-xs text-ink-muted">
                        {p.sku ? `${p.sku} • ` : ''}{p.category} • Size: {p.size}
                      </div>
                      {itemKind === 'rent' && (item.condition_on_return || item.damage_note) && (
                        <div className="text-[11px] text-ink-muted mt-1">
                          Return: {item.condition_on_return || 'Recorded'}{' '}
                          {item.damage_note ? `· ${item.damage_note}` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <span className="text-xs text-ink-muted block">
                      {itemKind === 'sale' ? 'Sale Price' : 'Rent'}
                    </span>
                    <span className="font-extrabold text-brown text-base">
                      ₹{Number(item.rent_price || p.rent_price || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Dates & Billing Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 pt-2">
          <div className="p-4 bg-cream border border-beige rounded-xl space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-muted">
              <Calendar className="w-3.5 h-3.5 text-brown" />
              <span>{isRental ? 'Rental Schedule' : 'Sale Date'}</span>
            </div>
            {isRental ? (
              <div className="text-xs sm:text-sm space-y-1 text-ink">
                <div>
                  Pickup Date: <strong>{booking.rent_date}</strong>
                </div>
                <div>
                  Due Return Date: <strong>{booking.due_date}</strong>
                </div>
                {booking.picked_up_at && (
                  <div className="text-xs text-ink-muted">
                    Picked up: {formatDateTimeIST(booking.picked_up_at)}
                  </div>
                )}
                {booking.returned_at && (
                  <div className="text-xs text-ink-muted">
                    Returned: {formatDateTimeIST(booking.returned_at)}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm font-bold text-ink">{booking.rent_date}</div>
            )}
            {booking.notes && (
              <p className="text-xs text-ink-muted pt-1 border-t border-beige">{booking.notes}</p>
            )}
            {booking.cancel_reason && (
              <p className="text-xs text-ink pt-1 border-t border-beige font-medium">
                Cancel reason: {booking.cancel_reason}
              </p>
            )}
          </div>

          <div className="p-4 bg-cream border border-beige rounded-xl space-y-1.5 text-sm">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>Subtotal</span>
              <span className="font-semibold text-ink">₹{subtotal.toLocaleString('en-IN')}</span>
            </div>
            {discount > 0 && (
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Discount</span>
                <span className="font-semibold text-ink">- ₹{discount.toLocaleString('en-IN')}</span>
              </div>
            )}
            {isRental && lateFee > 0 && (
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Late Fee</span>
                <span className="font-semibold text-ink">₹{lateFee.toLocaleString('en-IN')}</span>
              </div>
            )}
            {isRental && damageCharge > 0 && (
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Damage Charge</span>
                <span className="font-semibold text-ink">₹{damageCharge.toLocaleString('en-IN')}</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-1.5 border-t border-beige font-bold text-ink">
              <span>Bill Total (Charges)</span>
              <span className="text-brown">₹{netCharges.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-ink-muted pt-1">
              <span>Paid Towards Charges</span>
              <span className="font-semibold text-brown">
                ₹{Number(financials.paid_in_charges || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>Balance Due</span>
              <span className="font-semibold text-ink">
                ₹{Number(financials.balance_due || 0).toLocaleString('en-IN')}
              </span>
            </div>
            {isRental && (depositAmount > 0 || Number(financials.deposit_held || 0) > 0) && (
              <div className="mt-2 pt-2 border-t border-dashed border-tan/50 space-y-1">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>Security Deposit (Refundable · Separate)</span>
                  <span className="font-semibold text-ink">₹{depositAmount.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>Deposit Currently Held</span>
                  <span className="font-semibold text-brown-mid">
                    ₹{Number(financials.deposit_held || 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Payments Panel */}
      <div className="bg-surface rounded-xl border border-beige p-5 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-center justify-between border-b border-beige pb-3">
          <div>
            <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
              <IndianRupee className="w-5 h-5 text-brown" /> Payments Ledger
            </h2>
            <p className="text-xs text-ink-muted">
              Record incoming payments or deposit refunds for this {isRental ? 'rental' : 'sale'}.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold uppercase bg-beige/40 border border-beige text-ink">
            {financials.payment_status || 'unpaid'}
          </span>
        </div>

        {(booking.payments || []).length === 0 ? (
          <p className="text-xs text-ink-muted italic">No payments recorded yet.</p>
        ) : (
          <div className="divide-y divide-beige border border-beige rounded-xl overflow-hidden">
            {booking.payments.map((pmt) => (
              <div
                key={pmt.id}
                className="p-3.5 bg-cream/40 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
              >
                <div>
                  <span className="font-bold text-ink capitalize">
                    {pmt.direction === 'out' ? 'Refund / Out' : 'Received'} · {pmt.purpose}
                  </span>
                  <span className="text-xs text-ink-muted block">
                    {pmt.method?.toUpperCase()} • {formatDateTimeIST(pmt.paid_at)}
                    {pmt.note ? ` · ${pmt.note}` : ''}
                  </span>
                </div>
                <span
                  className={`font-extrabold ${
                    pmt.direction === 'out' ? 'text-brown' : 'text-brown'
                  }`}
                >
                  {pmt.direction === 'out' ? '- ' : '+ '}₹{Number(pmt.amount).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddPayment} noValidate className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2">
          <div className="sm:col-span-3">
            <label className="block text-xs text-ink-muted mb-1">Amount (₹)</label>
            <input
              type="number"
              min="1"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-ink-muted mb-1">Method</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank</option>
              <option value="other">Other</option>
            </select>
          </div>
          {isRental && (
            <>
              <div className="sm:col-span-2">
                <label className="block text-xs text-ink-muted mb-1">Direction</label>
                <select
                  value={paymentDirection}
                  onChange={(e) => setPaymentDirection(e.target.value)}
                  className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
                >
                  <option value="in">In</option>
                  <option value="out">Out (Refund)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-ink-muted mb-1">Purpose</label>
                <select
                  value={paymentPurpose}
                  onChange={(e) => setPaymentPurpose(e.target.value)}
                  className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
                >
                  <option value="rent">Rent</option>
                  <option value="deposit">Deposit</option>
                  <option value="late_fee">Late Fee</option>
                  <option value="damage">Damage</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </>
          )}
          <div className={isRental ? 'sm:col-span-3' : 'sm:col-span-5'}>
            <label className="block text-xs text-ink-muted mb-1">Note (Optional)</label>
            <input
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="Reference or note"
              className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
            />
          </div>
          <div className={isRental ? 'sm:col-span-12 flex justify-end' : 'sm:col-span-2 flex items-end'}>
            <button
              type="submit"
              disabled={actionBusy || !paymentAmount}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {actionBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Add Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
