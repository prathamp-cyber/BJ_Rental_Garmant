import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Search, RefreshCw, AlertCircle, IndianRupee, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import BookingTable from '../components/bookings/BookingTable'
import OnlineOrdersPanel from '../components/bookings/OnlineOrdersPanel'
import Pagination from '../components/ui/Pagination'
import ListFilterHeader from '../components/ui/ListFilterHeader'

function formatRupees(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export default function BookingsListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [summary, setSummary] = useState({ totalCharges: 0, totalDepositHeld: 0 })

  // Filters & Pagination synced with URL query params
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '')
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '')
  const activePanel = searchParams.get('tab') === 'online_orders' ? 'online_orders' : 'bookings'
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0)
  const kindFilter = searchParams.get('kind') || 'ALL'
  const statusFilter = searchParams.get('status') || 'ALL'
  const periodFilter = searchParams.get('period') || 'ALL'
  const depositFilter = searchParams.get('deposit') || 'ALL'

  const updateUrlParams = useCallback(
    (updates) => {
      const next = new URLSearchParams(searchParams)
      for (const [key, val] of Object.entries(updates)) {
        if (!val || val === 'ALL') {
          next.delete(key)
        } else {
          next.set(key, val)
        }
      }
      setSearchParams(next, { replace: false })
    },
    [searchParams, setSearchParams]
  )

  const setKindFilter = (val) => updateUrlParams({ kind: val, status: 'ALL', period: 'ALL', deposit: 'ALL' })
  const setStatusFilter = (val) => updateUrlParams({ status: val })

  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize] = useState(24)
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const activeControllerRef = useRef(null)

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery)
    }, 300)
    return () => clearTimeout(handler)
  }, [searchQuery])

  useEffect(() => {
    setCurrentPage(1)
  }, [debouncedSearch, kindFilter, statusFilter, periodFilter, depositFilter])

  const fetchBookings = useCallback(async ({ silent = false } = {}) => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort()
    }
    const controller = new AbortController()
    activeControllerRef.current = controller

    if (!silent) {
      setLoading(true)
    }
    setError(null)
    try {
      const res = await api.getPaginatedBookings({
        page: currentPage,
        pageSize,
        search: debouncedSearch,
        kind: kindFilter,
        status: statusFilter,
        period: periodFilter,
        deposit: depositFilter,
        signal: controller.signal,
      })
      if (activeControllerRef.current !== controller) return
      setBookings(res.bookings)
      setTotalCount(res.totalCount)
      setTotalPages(res.totalPages)
      setSummary(res.summary || { totalCharges: 0, totalDepositHeld: 0 })
    } catch (err) {
      if (isAbortError(err) || activeControllerRef.current !== controller) return
      console.error('Error fetching bookings:', err)
      setError(formatErrorMessage(err, 'Failed to load orders and rentals.'))
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null
        setLoading(false)
      }
    }
  }, [currentPage, pageSize, debouncedSearch, kindFilter, statusFilter, periodFilter, depositFilter])

  const loadPendingOrdersCount = useCallback(async () => {
    try {
      const count = await api.getPendingOrdersCount()
      setPendingOrdersCount(Number(count ?? 0))
    } catch {
      // Non-blocking pending badge
    }
  }, [])

  useEffect(() => {
    loadPendingOrdersCount()
  }, [loadPendingOrdersCount])

  useFocusAndSyncRefresh(() => {
    loadPendingOrdersCount()
    if (activePanel === 'bookings') {
      fetchBookings({ silent: true })
    }
  })

  const handlePanelChange = (nextTab) => {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'online_orders') {
      next.set('tab', 'online_orders')
    } else {
      next.delete('tab')
    }
    setSearchParams(next)
  }

  useEffect(() => {
    if (activePanel === 'bookings') {
      fetchBookings()
    }
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort()
      }
    }
  }, [activePanel, fetchBookings])

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const handleClearFilters = () => {
    setSearchQuery('')
    setDebouncedSearch('')
    setSearchParams({}, { replace: false })
    setCurrentPage(1)
  }

  const activeFilterParts = [
    kindFilter === 'rent'
      ? 'Rentals'
      : kindFilter === 'rentals'
        ? 'Rentals (All)'
        : kindFilter === 'sale'
          ? 'Sales'
          : kindFilter === 'mixed'
            ? 'Rent + Buy'
            : '',
    statusFilter !== 'ALL' ? statusFilter : '',
    periodFilter === 'this_month' ? 'This Month' : '',
    depositFilter === 'held' ? 'Deposits Held' : '',
    debouncedSearch ? `"${debouncedSearch}"` : '',
  ].filter(Boolean)

  return (
    <div className="space-y-6">
      <ListFilterHeader
        filterLabel={activeFilterParts.join(' · ')}
        onClearFilter={activeFilterParts.length > 0 ? handleClearFilters : undefined}
      />

      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-semibold text-ink tracking-tight">
            Sales &amp; Rentals
          </h1>
          <p className="text-sm text-ink-muted">
            Track garment sales, rental bookings, returns, deposits, and invoices.
          </p>
        </div>
        <Link
          to="/admin/new-entry"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown hover:bg-brown-mid text-white font-semibold text-sm rounded-xl shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" /> New Entry
        </Link>
      </div>

      {/* View Switcher: Bookings & Sales vs Online QR Orders */}
      <div className="flex items-center gap-2 border-b border-beige pb-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => handlePanelChange('bookings')}
          className={`px-4 py-2 rounded-t-xl text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activePanel === 'bookings'
              ? 'bg-brown text-white shadow-xs'
              : 'text-ink-muted hover:text-ink hover:bg-beige/40'
          }`}
        >
          Bookings &amp; Sales
        </button>
        <button
          type="button"
          onClick={() => handlePanelChange('online_orders')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-t-xl text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activePanel === 'online_orders'
              ? 'bg-brown text-white shadow-xs'
              : 'text-ink-muted hover:text-ink hover:bg-beige/40'
          }`}
        >
          <span>Online QR Orders</span>
          {pendingOrdersCount > 0 && (
            <span
              className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold ${
                activePanel === 'online_orders'
                  ? 'bg-white text-brown'
                  : 'bg-beige/60 text-ink border border-tan'
              }`}
            >
              {pendingOrdersCount}
            </span>
          )}
        </button>
      </div>

      {activePanel === 'online_orders' ? (
        <OnlineOrdersPanel onCountChange={setPendingOrdersCount} />
      ) : (
        <>
          {/* Filters Bar */}
      <div className="bg-surface p-4 rounded-xl border border-beige shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            <input
              type="text"
              placeholder="Search by customer name, phone, or order #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-base lg:text-sm text-ink border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
          </div>

          <div className="w-full sm:w-52">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter transactions by status"
              className="w-full px-3.5 py-2.5 min-h-[44px] text-base lg:text-sm border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none bg-surface text-ink font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="RESERVED">Reserved (Rental)</option>
              <option value="ACTIVE">Active (Out on Rent)</option>
              <option value="OVERDUE">Overdue (Rental)</option>
              <option value="RETURNED">Returned (Rental)</option>
              <option value="COMPLETED">Sold (Completed Sale)</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        {/* Kind Filter Chips: All | Rentals | Sales */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-beige/60">
          <span className="text-xs font-semibold text-ink-muted mr-1">Show:</span>
          {[
            { value: 'ALL', label: 'All' },
            { value: 'rentals', label: 'Rentals (All)' },
            { value: 'rent', label: 'Rent Only' },
            { value: 'sale', label: 'Sales' },
            { value: 'mixed', label: 'Mixed' },
          ].map((chip) => {
            const active = kindFilter === chip.value
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => setKindFilter(chip.value)}
                className={`px-3.5 py-1.5 min-h-[36px] rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-brown text-white border-brown shadow-xs'
                    : 'bg-beige/40 text-ink border-beige hover:border-brown/40'
                }`}
              >
                {chip.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Period / Deposit Summary Banner */}
      {!loading && !error && periodFilter === 'this_month' && kindFilter === 'sale' && (
        <div
          data-testid="sales-month-summary"
          className="bg-surface border border-beige rounded-xl px-5 py-4 shadow-xs flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cream text-brown border border-tan">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Sales This Month ({totalCount} {totalCount === 1 ? 'Sale' : 'Sales'})
              </p>
              <p className="text-xl font-extrabold text-ink">{formatRupees(summary.totalCharges)}</p>
            </div>
          </div>
          <span className="text-xs text-ink-muted font-medium">Completed sales in current month</span>
        </div>
      )}

      {!loading && !error && depositFilter === 'held' && (
        <div
          data-testid="deposits-held-summary"
          className="bg-surface border border-tan/50 rounded-xl px-5 py-4 shadow-xs flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-beige text-ink border border-tan/50">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Security Deposits Held ({totalCount} {totalCount === 1 ? 'Rental' : 'Rentals'})
              </p>
              <p className="text-xl font-extrabold text-ink">{formatRupees(summary.totalDepositHeld)}</p>
            </div>
          </div>
          <span className="text-xs text-ink-muted font-medium">Active & reserved rentals holding refundable deposit</span>
        </div>
      )}

      {/* Main Content Area */}
      {loading ? (
        <div className="py-16 text-center">
          <RefreshCw className="w-8 h-8 animate-spin text-brown mx-auto mb-3" />
          <p className="text-sm font-medium text-ink-muted">Loading transactions...</p>
        </div>
      ) : error ? (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <div className="flex-1 text-sm font-medium">{error}</div>
          <button
            onClick={fetchBookings}
            className="px-4 py-2 min-h-[44px] bg-surface border border-beige hover:bg-cream text-ink font-semibold text-xs rounded-lg transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <BookingTable bookings={bookings} />
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalCount}
            pageSize={pageSize}
            onPageChange={handlePageChange}
            loading={loading}
          />
        </>
      )}
        </>
      )}
    </div>
  )
}
