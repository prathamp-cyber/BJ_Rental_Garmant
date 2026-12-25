import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Ban,
  CalendarCheck,
  Clock,
  IndianRupee,
  Loader2,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
  X,
} from 'lucide-react'
import { api, photoUrl } from '../lib/api'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import { formatBillDate, formatBillInr } from '../lib/billShare'
import BookingStatusBadge, { TransactionKindBadge } from '../components/bookings/BookingStatusBadge'
import GarmentPlaceholder from '../components/inventory/GarmentPlaceholder'
import AnimatedTick from '../components/ui/AnimatedTick'
import { CardListSkeleton } from '../components/ui/Skeleton'
import Pagination from '../components/ui/Pagination'
import PrintableBillModal from '../components/bookings/PrintableBillModal'
import {
  CancelActionDrawer,
  EditBookingDrawer,
  PaymentActionDrawer,
  ReturnActionDrawer,
} from '../components/bookings/FindEntryActions'

const PAGE_SIZE = 15

const QUICK_FILTERS = [
  { key: 'ALL', label: 'All Bills', icon: null },
  { key: 'TODAY_PICKUPS', label: "Today's pickups", icon: PackageCheck, countKey: 'todayPickups' },
  { key: 'TODAY_RETURNS', label: "Today's returns", icon: RotateCcw, countKey: 'todayReturns' },
  { key: 'OVERDUE', label: 'Overdue', icon: AlertTriangle, countKey: 'overdue' },
  { key: 'BALANCE_PENDING', label: 'Balance pending', icon: Wallet, countKey: 'balancePending' },
]

export default function FindEntryPage() {
  const toast = useToast()
  const searchInputRef = useRef(null)
  const pickupLockRef = useRef(new Set())

  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [quickFilter, setQuickFilter] = useState('ALL')
  const [currentPage, setCurrentPage] = useState(1)

  const [bookings, setBookings] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [counts, setCounts] = useState({
    todayPickups: 0,
    todayReturns: 0,
    overdue: 0,
    balancePending: 0,
  })
  const [shopSettings, setShopSettings] = useState(null)
  const [siteSettings, setSiteSettings] = useState(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Per-card open inline drawer state: { bookingId, action: 'payment' | 'return' | 'edit' | 'cancel' }
  const [openDrawer, setOpenDrawer] = useState(null)
  const [billModalBooking, setBillModalBooking] = useState(null)
  const [pickupBusyId, setPickupBusyId] = useState(null)
  const [recentTick, setRecentTick] = useState(null)
  const tickTimerRef = useRef(0)

  const triggerTick = useCallback((bookingId, actionType) => {
    const labelMap = {
      payment: 'Payment saved',
      return: 'Return saved',
      pickup: 'Picked up',
      edit: 'Changes saved',
      cancel: 'Cancelled',
    }
    if (tickTimerRef.current) window.clearTimeout(tickTimerRef.current)
    setRecentTick({ bookingId, label: labelMap[actionType] || 'Saved' })
    tickTimerRef.current = window.setTimeout(() => {
      setRecentTick(null)
    }, 4500)
  }, [])

  useEffect(() => {
    return () => {
      if (tickTimerRef.current) window.clearTimeout(tickTimerRef.current)
    }
  }, [])

  // Auto-focus search box when opening /admin/find-entry
  useEffect(() => {
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus()
    }, 40)
    return () => window.clearTimeout(timer)
  }, [])

  // Load showroom settings for late fee grace days & bill header info
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    Promise.all([
      api.getShopSettings({ signal: controller.signal }).catch(() => null),
      api.getSiteSettings({ signal: controller.signal }).catch(() => null),
    ]).then(([shop, site]) => {
      if (!active) return
      setShopSettings(shop)
      setSiteSettings(site)
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setCurrentPage(1)
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadBookings = useCallback(
    async (signal, { silent = false } = {}) => {
      if (!silent) {
        setLoading(true)
      }
      setError(null)
      try {
        const res = await api.getPaginatedBookings({
          page: currentPage,
          pageSize: PAGE_SIZE,
          search: debouncedSearch,
          quickFilter,
          signal,
        })
        if (signal?.aborted) return
        setBookings(res.bookings || [])
        setTotalCount(res.totalCount ?? 0)
        setTotalPages(res.totalPages ?? 1)
        if (res.counts) {
          setCounts(res.counts)
        }
      } catch (err) {
        if (isAbortError(err)) return
        setError(formatErrorMessage(err, 'Failed to load entries.'))
      } finally {
        if (!signal?.aborted) setLoading(false)
      }
    },
    [currentPage, debouncedSearch, quickFilter]
  )

  useEffect(() => {
    const controller = new AbortController()
    loadBookings(controller.signal)
    return () => controller.abort()
  }, [loadBookings])

  useFocusAndSyncRefresh(
    () => loadBookings(undefined, { silent: true }),
    { pause: Boolean(openDrawer || billModalBooking) }
  )

  const handleRefreshAfterMutation = useCallback(
    async (updatedBookingId, actionType = null) => {
      if (updatedBookingId && actionType) {
        triggerTick(updatedBookingId, actionType)
      }
      await loadBookings()
      if (billModalBooking && billModalBooking.id === updatedBookingId) {
        api
          .getBookingById(updatedBookingId)
          .then((b) => b && setBillModalBooking(b))
          .catch(() => {})
      }
    },
    [billModalBooking, loadBookings, triggerTick]
  )

  const handlePickup = async (booking) => {
    if (pickupLockRef.current.has(booking.id)) return
    pickupLockRef.current.add(booking.id)
    setPickupBusyId(booking.id)
    try {
      await api.pickupBooking(booking.id)
      toast.success(`Bill ${booking.booking_no} marked picked up.`)
      await handleRefreshAfterMutation(booking.id, 'pickup')
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to mark rental as picked up.'))
    } finally {
      pickupLockRef.current.delete(booking.id)
      setPickupBusyId(null)
    }
  }

  const toggleDrawer = (bookingId, action) => {
    setOpenDrawer((prev) =>
      prev?.bookingId === bookingId && prev?.action === action ? null : { bookingId, action }
    )
  }

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Page Title & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">Find Entry</h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
            Look up any bill by number, customer mobile, name, or garment code and take counter actions inline.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadBookings()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-xl border border-beige bg-surface hover:bg-beige/40 text-xs font-semibold text-ink cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-brown' : 'text-ink-muted'}`} />
            Refresh
          </button>
          <Link
            to="/admin/new-entry"
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs sm:text-sm font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" />
            New Entry
          </Link>
        </div>
      </div>

      {/* Auto-focused Search + Quick Filters */}
      <div className="bg-surface rounded-2xl border border-beige p-4 sm:p-5 shadow-xs space-y-4">
        <div className="relative">
          <Search className="w-5 h-5 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchInput) {
                e.preventDefault()
                setSearchInput('')
              }
            }}
            placeholder="Search bill # (e.g. BK-0012), mobile, customer name, or item code (e.g. BJ-0001)..."
            aria-label="Search entries by bill number, mobile number, customer name, or item code"
            className="w-full pl-11 pr-10 py-3 min-h-[48px] rounded-xl border border-beige bg-cream/60 text-base lg:text-sm text-ink placeholder:text-ink-muted/80 focus:outline-none focus:ring-2 focus:ring-brown/25 focus:border-brown"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('')
                searchInputRef.current?.focus()
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-beige/40 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* IST Quick Filter Pills with Live Counts */}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Quick filters">
          {QUICK_FILTERS.map((f) => {
            const Icon = f.icon
            const active = quickFilter === f.key
            const badgeCount = f.countKey ? counts[f.countKey] ?? 0 : null
            const isOverduePill = f.key === 'OVERDUE' && badgeCount > 0

            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setQuickFilter(f.key)
                  setCurrentPage(1)
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-brown text-white border-brown shadow-xs'
                    : isOverduePill
                      ? 'bg-beige/40 text-ink border-brown/45 hover:border-brown'
                      : 'bg-cream text-ink border-beige hover:bg-beige/40'
                }`}
              >
                {Icon && (
                  <Icon
                    className={`w-3.5 h-3.5 ${
                      active ? 'text-white' : isOverduePill ? 'text-brown' : 'text-ink-muted'
                    }`}
                  />
                )}
                <span>{f.label}</span>
                {badgeCount !== null && (
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : isOverduePill
                          ? 'bg-brown text-white'
                          : 'bg-surface border border-beige text-ink'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Results Count Header */}
      <div className="flex items-center justify-between text-xs text-ink-muted px-1">
        <span>
          Showing <strong className="text-ink">{bookings.length}</strong> of{' '}
          <strong className="text-ink">{totalCount}</strong> matching bill{totalCount === 1 ? '' : 's'} · Newest first
        </span>
        {(debouncedSearch || quickFilter !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setSearchInput('')
              setQuickFilter('ALL')
              setCurrentPage(1)
              searchInputRef.current?.focus()
            }}
            className="font-semibold text-brown hover:underline cursor-pointer"
          >
            Reset search & filter
          </button>
        )}
      </div>

      {error && (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-brown shrink-0" />
          <div className="flex-1 text-sm font-medium">{error}</div>
          <button
            type="button"
            onClick={() => loadBookings()}
            className="px-3.5 py-2 min-h-[38px] rounded-lg bg-surface border border-beige text-xs font-semibold text-ink hover:bg-cream cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && bookings.length === 0 ? (
        <CardListSkeleton count={3} heightClass="h-32" />
      ) : bookings.length === 0 ? (
        <div className="bg-surface rounded-2xl border border-beige p-8 sm:p-12 text-center shadow-xs space-y-3">
          <div className="w-12 h-12 rounded-full bg-beige/40 border border-beige flex items-center justify-center mx-auto text-brown">
            <CalendarCheck className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-ink">No matching bills found</h2>
          <p className="text-sm text-ink-muted max-w-md mx-auto">
            Try searching by bill number, customer name, 10-digit mobile number, or item SKU code.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {bookings.map((booking, idx) => {
            const fin = booking.financials || {}
            const items = Array.isArray(booking.items) ? booking.items : []
            const isRental = booking.kind === 'rent' || booking.kind === 'mixed'
            const overdueDays = Number(fin.overdue_days || 0)
            const chargesTotal = Number(fin.charges_total || 0)
            const balanceDue = Number(fin.balance_due || 0)
            const depositExpected = Number(booking.deposit_amount ?? fin.deposit_expected ?? 0)
            const depositHeld = Number(fin.deposit_held || 0)

            const canPay =
              booking.status !== 'cancelled' &&
              (balanceDue > 0 || (isRental && depositExpected > depositHeld))
            const canPickup = isRental && booking.status === 'reserved'
            const canReturn =
              isRental &&
              booking.status === 'active' &&
              items.some((it) => (it.item_kind || 'rent') === 'rent' && it.status === 'picked_up')
            const canEdit = booking.status === 'reserved' || booking.status === 'active'
            const canCancel =
              (booking.kind === 'sale' && booking.status === 'completed') ||
              (isRental && booking.status === 'reserved')

            const activeAction =
              openDrawer?.bookingId === booking.id ? openDrawer.action : null

            return (
              <article
                key={booking.id}
                data-testid={`booking-card-${booking.booking_no}`}
                style={{ '--stagger-idx': idx }}
                className={`admin-list-item admin-card-lift bg-surface rounded-2xl border p-4 sm:p-5 shadow-xs ${
                  booking.status === 'active' && overdueDays > 0
                    ? 'border-brown/50'
                    : 'border-beige'
                }`}
              >
                {/* Header Row: Bill No, Customer, Status */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 pb-3 border-b border-beige/80">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-brown">
                        {booking.booking_no}
                      </span>
                      <TransactionKindBadge kind={booking.kind} />
                      <BookingStatusBadge
                        kind={booking.kind}
                        status={booking.status}
                        overdueDays={overdueDays}
                      />
                      {recentTick?.bookingId === booking.id && (
                        <AnimatedTick size={18} variant="pill" label={recentTick.label} />
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="font-bold text-ink">{booking.customer_name}</span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
                        <Phone className="w-3.5 h-3.5 text-brown/80" />
                        {booking.customer_phone}
                      </span>
                    </div>
                  </div>

                  {/* Key Dates & Financials Summary */}
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-3 sm:gap-5 pt-1 sm:pt-0 text-xs flex-shrink-0">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider text-ink-muted block">
                        {isRental ? 'Pickup · Return' : 'Sale Date'}
                      </span>
                      {isRental ? (
                        <span className="font-semibold text-ink inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3 text-ink-muted shrink-0" />
                          {formatBillDate(booking.rent_date)} →{' '}
                          <span className={overdueDays > 0 ? 'text-brown font-bold' : ''}>
                            {formatBillDate(booking.due_date)}
                          </span>
                        </span>
                      ) : (
                        <span className="font-semibold text-ink mt-0.5 block">
                          {formatBillDate(booking.rent_date)}
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="text-[11px] uppercase tracking-wider text-ink-muted block">
                        Balance Due
                      </span>
                      <span
                        className={`text-sm font-extrabold block mt-0.5 ${
                          balanceDue > 0 ? 'text-brown' : 'text-ink'
                        }`}
                      >
                        {formatBillInr(balanceDue)}
                        {chargesTotal > 0 && balanceDue > 0 && (
                          <span className="text-[11px] font-normal text-ink-muted">
                            {' '}
                            / {formatBillInr(chargesTotal)}
                          </span>
                        )}
                      </span>
                    </div>

                    {isRental && (depositExpected > 0 || depositHeld > 0) && (
                      <div>
                        <span className="text-[11px] uppercase tracking-wider text-ink-muted block">
                          Deposit Held
                        </span>
                        <span className="text-sm font-bold text-ink block mt-0.5">
                          {formatBillInr(depositHeld)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Items List */}
                <div className="py-3 space-y-2">
                  {items.map((it) => {
                    const p = it.piece || {}
                    const itemKind = it.item_kind === 'sale' ? 'sale' : 'rent'
                    return (
                      <div
                        key={it.id || it.piece_id}
                        className="flex items-center justify-between gap-2.5 bg-cream/60 border border-beige/70 rounded-xl px-3 py-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-beige/40 border border-beige overflow-hidden flex items-center justify-center shrink-0">
                            {p.photo_url ? (
                              <img
                                src={photoUrl(p.photo_url, 240)}
                                alt={p.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <GarmentPlaceholder compact />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-ink truncate">
                              {p.name || 'Garment'}
                            </div>
                            <div className="text-[11px] text-ink-muted flex flex-wrap items-center gap-1.5">
                              {p.sku && <span className="font-mono font-semibold">{p.sku}</span>}
                              <span>· {itemKind === 'sale' ? 'Buy' : 'Rent'}</span>
                              {it.status === 'returned' && (
                                <span className="px-1.5 py-0.5 rounded bg-surface border border-beige text-[10px] font-bold uppercase text-ink">
                                  Returned
                                </span>
                              )}
                              {it.status === 'cancelled' && (
                                <span className="px-1.5 py-0.5 rounded bg-beige/40 border border-beige text-[10px] font-bold uppercase text-ink-muted">
                                  Cancelled
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs sm:text-sm font-bold text-ink whitespace-nowrap">
                          {formatBillInr(it.rent_price)}
                        </span>
                      </div>
                    )
                  })}
                </div>

                {booking.cancel_reason && booking.status === 'cancelled' && (
                  <div className="mb-3 text-xs text-ink-muted bg-beige/40 border border-beige rounded-lg px-3 py-1.5">
                    <strong className="text-ink">Cancel Reason:</strong> {booking.cancel_reason}
                  </div>
                )}

                {/* Direct Inline Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-beige/60">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => setBillModalBooking(booking)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl border border-beige bg-cream hover:bg-beige/40 text-xs font-semibold text-ink cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-brown" />
                      Bill / WhatsApp
                    </button>

                    {canPay && (
                      <button
                        type="button"
                        onClick={() => toggleDrawer(booking.id, 'payment')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          activeAction === 'payment'
                            ? 'bg-brown text-white border-brown'
                            : 'bg-cream hover:bg-beige/40 text-ink border-beige'
                        }`}
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        Record Payment
                      </button>
                    )}

                    {canPickup && (
                      <button
                        type="button"
                        disabled={pickupBusyId === booking.id}
                        onClick={() => handlePickup(booking)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {pickupBusyId === booking.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <PackageCheck className="w-3.5 h-3.5" />
                        )}
                        Mark Picked Up
                      </button>
                    )}

                    {canReturn && (
                      <button
                        type="button"
                        onClick={() => toggleDrawer(booking.id, 'return')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                          activeAction === 'return'
                            ? 'bg-brown text-white'
                            : 'bg-brown hover:bg-brown-mid text-white'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Mark Returned
                      </button>
                    )}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => toggleDrawer(booking.id, 'edit')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          activeAction === 'edit'
                            ? 'bg-brown text-white border-brown'
                            : 'bg-surface hover:bg-beige/40 text-ink border-beige'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => toggleDrawer(booking.id, 'cancel')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          activeAction === 'cancel'
                            ? 'bg-brown text-white border-ink'
                            : 'bg-beige/40 hover:bg-beige/60 text-ink border-brown/35'
                        }`}
                      >
                        <Ban className="w-3.5 h-3.5 text-brown" />
                        Cancel
                      </button>
                    )}
                  </div>

                  <Link
                    to={`/admin/bookings/${booking.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-brown py-1.5 px-1"
                  >
                    Full Ledger <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {/* Inline Action Drawers */}
                {activeAction === 'payment' && (
                  <PaymentActionDrawer
                    booking={booking}
                    onUpdated={handleRefreshAfterMutation}
                    onClose={() => setOpenDrawer(null)}
                  />
                )}
                {activeAction === 'return' && (
                  <ReturnActionDrawer
                    booking={booking}
                    shopSettings={shopSettings}
                    onUpdated={handleRefreshAfterMutation}
                    onClose={() => setOpenDrawer(null)}
                  />
                )}
                {activeAction === 'edit' && (
                  <EditBookingDrawer
                    booking={booking}
                    onUpdated={handleRefreshAfterMutation}
                    onClose={() => setOpenDrawer(null)}
                  />
                )}
                {activeAction === 'cancel' && (
                  <CancelActionDrawer
                    booking={booking}
                    onUpdated={handleRefreshAfterMutation}
                    onClose={() => setOpenDrawer(null)}
                  />
                )}
              </article>
            )
          })}
        </div>
      )}

      {!loading && totalPages > 1 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
        />
      )}

      {billModalBooking && (
        <PrintableBillModal
          booking={billModalBooking}
          siteSettings={siteSettings}
          onClose={() => setBillModalBooking(null)}
        />
      )}
    </div>
  )
}
