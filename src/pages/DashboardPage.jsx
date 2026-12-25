import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  IndianRupee,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Star,
} from 'lucide-react'
import { api } from '../lib/api'
import { formatDateIST } from '../lib/dates'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { SHOP_CONFIG } from '../config/shop'
import CountUpNumber from '../components/ui/CountUpNumber'
import { SkeletonBlock, TableRowsSkeleton } from '../components/ui/Skeleton'

function formatRupees(value) {
  const num = Number(value || 0)
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function formatShortDate(value) {
  return formatDateIST(value)
}

export default function DashboardPage() {
  const [stats, setStats] = useState({
    totalPieces: 0,
    availablePieces: 0,
    activeRentals: 0,
    overdueRentals: 0,
    upcomingPickups: 0,
    returnsDueToday: 0,
    depositsHeld: 0,
    salesThisMonth: 0,
    salesAmountThisMonth: 0,
    newEnquiries: 0,
    pendingReviews: 0,
  })
  const [overdueBookings, setOverdueBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const activeControllerRef = useRef(null)
  const navigate = useNavigate()

  const fetchDashboardData = useCallback(async ({ silent = false } = {}) => {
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
      const [statsData, overdueData] = await Promise.all([
        api.getDashboardStats({ signal: controller.signal }),
        api.getOverdueBookings({ signal: controller.signal }),
      ])
      if (activeControllerRef.current !== controller) return
      setStats(statsData || {})
      setOverdueBookings(Array.isArray(overdueData) ? overdueData : [])
    } catch (err) {
      if (isAbortError(err) || activeControllerRef.current !== controller) return
      console.error('Error loading dashboard data:', err)
      setError(formatErrorMessage(err, 'Failed to load dashboard statistics.'))
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    fetchDashboardData()
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort()
      }
    }
  }, [fetchDashboardData])

  useFocusAndSyncRefresh(() => fetchDashboardData({ silent: true }))

  const overdueCount = Number(stats.overdueRentals ?? stats.overdueBookings ?? overdueBookings.length ?? 0)
  const upcomingPickups = Number(stats.upcomingPickups ?? stats.upcomingPickups7d ?? 0)
  const kpiReady = !loading && !error

  return (
    <div className="space-y-8">
      {/* Greeting Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-brown-mid mb-1">
            {[SHOP_CONFIG.city, SHOP_CONFIG.instagram].filter(Boolean).join(' · ')}
          </p>
          <h1 className="font-sans text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
            Welcome to {SHOP_CONFIG.name}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Live overview of your boutique inventory, sales, rentals, deposits, and customer enquiries.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <Link
            to="/admin/new-entry"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown hover:bg-brown-mid text-white font-semibold text-sm rounded-xl shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Entry
          </Link>
          <Link
            to="/admin/find-entry"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-beige/40 hover:bg-beige/60 border border-brown/40 text-ink font-semibold text-sm rounded-xl shadow-xs transition-colors"
          >
            Find Entry
          </Link>
          <Link
            to="/admin/bookings"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-beige hover:bg-tan/25 border border-tan/50 text-ink font-semibold text-sm rounded-xl shadow-xs transition-colors"
          >
            All Bills
          </Link>
          <button
            onClick={fetchDashboardData}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-surface hover:bg-beige/40 border border-beige text-ink font-semibold text-sm rounded-xl shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-brown' : 'text-ink-muted'}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Top-level Error Banner */}
      {error && (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <div className="flex-1 text-sm font-medium">{error}</div>
          <button
            onClick={fetchDashboardData}
            className="px-4 py-2 min-h-[44px] bg-surface border border-beige hover:bg-cream text-ink font-semibold text-xs rounded-lg transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Grid (8 clickable operational metrics across inventory, sales, rentals, deposits, enquiries, reviews) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* 1. Pieces */}
        <Link
          to="/admin/inventory"
          aria-label="View all pieces"
          style={{ '--stagger-idx': 0 }}
          className="admin-list-item admin-card-lift bg-surface p-5 rounded-xl border border-beige shadow-sm flex items-center justify-between gap-3 cursor-pointer hover:border-brown/40 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider block">Pieces</span>
            <div className="text-2xl font-extrabold text-ink mt-1">
              {loading ? <SkeletonBlock className="h-7 w-14 my-0.5" /> : error ? <span className="text-ink-muted">—</span> : <CountUpNumber value={stats.totalPieces ?? 0} ready={kpiReady} />}
            </div>
            <span className="text-[11px] text-ink-muted mt-0.5 block">Total collection pieces</span>
          </div>
          <div className="p-3 rounded-xl bg-cream text-brown border border-tan flex-shrink-0 transition-colors group-hover:bg-brown group-hover:text-white">
            <Shirt className="w-6 h-6" />
          </div>
        </Link>

        {/* 2. Available now */}
        <Link
          to="/admin/inventory?status=available"
          aria-label="View available pieces"
          style={{ '--stagger-idx': 1 }}
          className="admin-list-item admin-card-lift bg-surface p-5 rounded-xl border border-beige shadow-sm flex items-center justify-between gap-3 cursor-pointer hover:border-tan group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider block">Available now</span>
            <div className="text-2xl font-extrabold text-brown mt-1">
              {loading ? <SkeletonBlock className="h-7 w-14 my-0.5" /> : error ? <span className="text-ink-muted">—</span> : <CountUpNumber value={stats.availablePieces ?? 0} ready={kpiReady} />}
            </div>
            <span className="text-[11px] text-brown/80 mt-0.5 block font-medium">Ready for sale or rent</span>
          </div>
          <div className="p-3 rounded-xl bg-cream text-brown border border-tan flex-shrink-0 transition-colors group-hover:bg-brown group-hover:text-white">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </Link>

        {/* 3. Active rentals */}
        <Link
          to="/admin/bookings?kind=rentals&status=ACTIVE"
          aria-label="View active rentals"
          style={{ '--stagger-idx': 2 }}
          className="admin-list-item admin-card-lift bg-surface p-5 rounded-xl border border-beige shadow-sm flex items-center justify-between gap-3 cursor-pointer hover:border-tan group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider block">Active rentals</span>
            <div className="text-2xl font-extrabold text-ink mt-1">
              {loading ? <SkeletonBlock className="h-7 w-14 my-0.5" /> : error ? <span className="text-ink-muted">—</span> : <CountUpNumber value={stats.activeRentals ?? 0} ready={kpiReady} />}
            </div>
            <span className="text-[11px] text-ink-muted mt-0.5 block font-medium">
              {upcomingPickups > 0 ? `${upcomingPickups} pickup${upcomingPickups === 1 ? '' : 's'} in 7d` : 'Reserved or out with client'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-beige text-ink border border-tan/50 flex-shrink-0 transition-colors group-hover:bg-tan group-hover:text-ink">
            <CalendarClock className="w-6 h-6" />
          </div>
        </Link>

        {/* 4. Overdue rentals */}
        <Link
          to="/admin/bookings?kind=rentals&status=OVERDUE"
          aria-label="View overdue rentals"
          style={{ '--stagger-idx': 3 }}
          className={`admin-list-item admin-card-lift bg-surface p-5 rounded-xl border shadow-sm flex items-center justify-between gap-3 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2 ${!loading && !error && overdueCount > 0 ? 'border-brown bg-beige/40 hover:border-brown-mid' : 'border-beige hover:border-brown/40'}`}
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider block">Overdue rentals</span>
            <div className={`text-2xl font-extrabold mt-1 ${!error && overdueCount > 0 ? 'text-ink' : 'text-brown'}`}>
              {loading ? <SkeletonBlock className="h-7 w-14 my-0.5" /> : error ? <span className="text-ink-muted">—</span> : <CountUpNumber value={overdueCount} ready={kpiReady} />}
            </div>
            <span className={`text-[11px] mt-0.5 block font-medium ${!error && overdueCount > 0 ? 'text-brown' : 'text-brown/80'}`}>
              {error ? 'Unable to check' : overdueCount > 0 ? 'Follow up on return' : 'All rentals on time'}
            </span>
          </div>
          <div className={`p-3 rounded-xl border flex-shrink-0 transition-colors ${!error && overdueCount > 0 ? 'bg-brown text-white border-ink group-hover:bg-brown-mid' : 'bg-cream text-brown border-tan group-hover:bg-brown group-hover:text-white'}`}>
            <AlertTriangle className="w-6 h-6" />
          </div>
        </Link>

        {/* 5. Sales this month */}
        <Link
          to="/admin/bookings?kind=sale&period=this_month"
          aria-label="View sales this month"
          style={{ '--stagger-idx': 4 }}
          className="admin-list-item admin-card-lift bg-surface p-5 rounded-xl border border-beige shadow-sm flex items-center justify-between gap-3 cursor-pointer hover:border-brown/40 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider block">Sales this month</span>
            <div className="text-2xl font-extrabold text-ink mt-1">
              {loading ? <SkeletonBlock className="h-7 w-14 my-0.5" /> : error ? <span className="text-ink-muted">—</span> : <CountUpNumber value={stats.salesThisMonth ?? 0} ready={kpiReady} />}
            </div>
            <span className="text-[11px] text-brown-mid mt-0.5 block font-semibold">
              {loading ? <SkeletonBlock className="h-3.5 w-20 mt-1" /> : error ? '—' : <><CountUpNumber value={stats.salesAmountThisMonth ?? 0} ready={kpiReady} format={formatRupees} /> billed</>}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-beige/40 text-brown border border-beige flex-shrink-0 transition-colors group-hover:bg-brown group-hover:text-white">
            <ShoppingBag className="w-6 h-6" />
          </div>
        </Link>

        {/* 6. Deposits held */}
        <Link
          to="/admin/bookings?kind=rentals&deposit=held"
          aria-label="View rentals with deposits held"
          style={{ '--stagger-idx': 5 }}
          className="admin-list-item admin-card-lift bg-surface p-5 rounded-xl border border-beige shadow-sm flex items-center justify-between gap-3 cursor-pointer hover:border-tan group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider block">Deposits held</span>
            <div className="text-2xl font-extrabold text-ink mt-1">
              {loading ? <SkeletonBlock className="h-7 w-20 my-0.5" /> : error ? <span className="text-ink-muted">—</span> : <CountUpNumber value={stats.depositsHeld ?? 0} ready={kpiReady} format={formatRupees} />}
            </div>
            <span className="text-[11px] text-ink-muted mt-0.5 block font-medium">
              Refundable security held
            </span>
          </div>
          <div className="p-3 rounded-xl bg-beige text-ink border border-tan/50 flex-shrink-0 transition-colors group-hover:bg-tan group-hover:text-ink">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </Link>

        {/* 7. New enquiries */}
        <Link
          to="/admin/website/enquiries?status=new"
          aria-label="View new enquiries"
          style={{ '--stagger-idx': 6 }}
          className="admin-list-item admin-card-lift bg-surface p-5 rounded-xl border border-beige shadow-sm flex items-center justify-between gap-3 cursor-pointer hover:border-brown/40 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider block">
              New enquiries
            </span>
            <div className={`text-2xl font-extrabold mt-1 ${!error && stats.newEnquiries > 0 ? 'text-brown' : 'text-ink'}`}>
              {loading ? <SkeletonBlock className="h-7 w-14 my-0.5" /> : error ? <span className="text-ink-muted">—</span> : <CountUpNumber value={stats.newEnquiries ?? 0} ready={kpiReady} />}
            </div>
            <span className={`text-[11px] mt-0.5 block font-medium ${!error && stats.newEnquiries > 0 ? 'text-brown' : 'text-ink-muted'}`}>
              {error ? 'Unable to load count' : stats.newEnquiries > 0 ? 'Open inbox to reply to leads' : 'Inbox caught up'}
            </span>
          </div>
          <div className={`p-3 rounded-xl flex-shrink-0 transition-colors ${!error && stats.newEnquiries > 0 ? 'bg-cream text-brown border border-tan group-hover:bg-brown group-hover:text-white' : 'bg-beige/40 text-ink-muted border border-beige group-hover:text-brown'}`}>
            <MessageSquare className="w-6 h-6" />
          </div>
        </Link>

        {/* 8. Pending reviews */}
        <Link
          to="/admin/website/reviews?status=pending"
          aria-label="View pending reviews"
          style={{ '--stagger-idx': 7 }}
          className="admin-list-item admin-card-lift bg-surface p-5 rounded-xl border border-beige shadow-sm flex items-center justify-between gap-3 cursor-pointer hover:border-brown/40 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider block">
              Pending reviews
            </span>
            <div className={`text-2xl font-extrabold mt-1 ${!error && stats.pendingReviews > 0 ? 'text-brown' : 'text-ink'}`}>
              {loading ? <SkeletonBlock className="h-7 w-14 my-0.5" /> : error ? <span className="text-ink-muted">—</span> : <CountUpNumber value={stats.pendingReviews ?? 0} ready={kpiReady} />}
            </div>
            <span className={`text-[11px] mt-0.5 block font-medium ${!error && stats.pendingReviews > 0 ? 'text-brown' : 'text-ink-muted'}`}>
              {error ? 'Unable to load count' : stats.pendingReviews > 0 ? 'Approve or reject submissions' : 'All reviews moderated'}
            </span>
          </div>
          <div className={`p-3 rounded-xl flex-shrink-0 transition-colors ${!error && stats.pendingReviews > 0 ? 'bg-beige text-ink border border-tan/50 group-hover:bg-brown group-hover:text-white group-hover:border-brown' : 'bg-beige/40 text-ink-muted border border-beige group-hover:text-brown'}`}>
            <Star className="w-6 h-6" />
          </div>
        </Link>
      </div>

      {/* Overdue Rentals Alert Table */}
      <section className="bg-surface rounded-xl border border-beige shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-beige flex flex-wrap items-center justify-between gap-3 bg-beige/40">
          <div className="flex items-center gap-2.5">
            <Clock className={`w-5 h-5 ${overdueBookings.length > 0 ? 'text-brown' : 'text-brown'}`} />
            <div>
              <h2 className="font-display text-lg font-bold text-ink">Overdue Rentals</h2>
              <p className="text-xs text-ink-muted">Rentals past their scheduled return date</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${
              overdueBookings.length > 0
                ? 'bg-brown text-white border-ink'
                : 'bg-cream text-brown border-tan'
            }`}>
              {loading ? 'Checking...' : `${overdueBookings.length} Overdue`}
            </span>
            <Link
              to="/admin/bookings?kind=rentals"
              className="text-xs font-semibold text-brown hover:underline inline-flex items-center gap-1 px-2 py-1"
            >
              All rentals <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="p-4">
            <TableRowsSkeleton rows={3} />
          </div>
        ) : error ? (
          <div className="p-6 text-sm text-brown font-medium">Unable to load overdue rentals right now.</div>
        ) : overdueBookings.length === 0 ? (
          <div className="p-6 flex items-center gap-3 text-sm text-brown bg-cream">
            <CheckCircle2 className="w-5 h-5 text-brown flex-shrink-0" />
            <div>
              <span className="font-semibold">All rentals are on schedule.</span>{' '}
              <span className="text-ink-muted">No unreturned pieces are past their due date.</span>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile card layout (< sm) */}
            <div className="divide-y divide-beige sm:hidden">
              {overdueBookings.map((b) => {
                const pieceLabel = b.piece?.name || b.items?.[0]?.piece_name || 'Garment Piece'
                const daysLate = Number(b.financials?.overdue_days || 0)
                return (
                  <div key={b.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">{b.customer_name}</div>
                        {b.customer_phone && (
                          <div className="text-xs text-ink-muted flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3" /> {b.customer_phone}
                          </div>
                        )}
                      </div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-brown text-white border border-ink flex-shrink-0">
                        {daysLate > 0 ? `${daysLate}d overdue` : 'Overdue'}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-ink">{pieceLabel}</span>
                      <span>Due {formatShortDate(b.due_date)}</span>
                    </div>
                    <Link
                      to={`/admin/bookings/${b.id}`}
                      className="inline-flex items-center justify-center gap-1.5 w-full min-h-[40px] px-3 py-2 rounded-lg bg-cream hover:bg-brown text-brown hover:text-white text-xs font-semibold transition-colors"
                    >
                      Record Return / View <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )
              })}
            </div>

            {/* Desktop table (>= sm) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-beige text-[11px] uppercase tracking-wider text-ink-muted bg-beige/40">
                    <th className="py-3 px-5 font-semibold">Customer</th>
                    <th className="py-3 px-4 font-semibold">Piece / Booking</th>
                    <th className="py-3 px-4 font-semibold">Due Date</th>
                    <th className="py-3 px-4 font-semibold">Overdue</th>
                    <th className="py-3 px-5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-beige">
                  {overdueBookings.map((b) => {
                    const pieceLabel = b.piece?.name || b.items?.[0]?.piece_name || 'Garment Piece'
                    const daysLate = Number(b.financials?.overdue_days || 0)
                    return (
                      <tr
                        key={b.id}
                        tabIndex={0}
                        onClick={() => navigate(`/admin/bookings/${b.id}`)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            navigate(`/admin/bookings/${b.id}`)
                          }
                        }}
                        className="hover:bg-beige/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-beige/40"
                      >
                        <td className="py-3.5 px-5">
                          <div className="font-semibold text-ink">{b.customer_name}</div>
                          {b.customer_phone && (
                            <div className="text-xs text-ink-muted">{b.customer_phone}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-ink">{pieceLabel}</div>
                          <div className="text-xs text-ink-muted">#{b.booking_no}</div>
                        </td>
                        <td className="py-3.5 px-4 text-ink">
                          {formatShortDate(b.due_date)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-brown text-white border border-ink">
                            {daysLate > 0 ? `${daysLate} day${daysLate === 1 ? '' : 's'}` : 'Overdue'}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <Link
                            to={`/admin/bookings/${b.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-lg bg-cream hover:bg-brown text-brown hover:text-white text-xs font-semibold transition-colors"
                          >
                            Manage <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {!loading && !error && stats.totalPieces === 0 && (
        <div className="bg-surface border border-beige rounded-xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-ink">
              Prepare your storefront catalogue
            </h2>
            <p className="text-sm text-ink-muted">
              Next steps: add your Bridal outfits, Cholis, Gowns, and Indo-Western Sarees in Inventory, upload photos, set sale or rental prices, and publish them when ready.
            </p>
          </div>
          <Link
            to="/admin/inventory/new"
            className="inline-flex items-center justify-center px-5 py-2.5 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-sm font-semibold shadow-xs flex-shrink-0"
          >
            Add First Piece
          </Link>
        </div>
      )}
    </div>
  )
}
