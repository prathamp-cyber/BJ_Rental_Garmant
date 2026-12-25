import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Search,
  RefreshCw,
  AlertCircle,
  Star,
  CheckCircle2,
  XCircle,
  Trash2,
  Clock,
  Loader2,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { formatDateTimeIST } from '../lib/dates'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import Pagination from '../components/ui/Pagination'
import ListFilterHeader from '../components/ui/ListFilterHeader'
import Modal from '../components/ui/Modal'
import { CardListSkeleton } from '../components/ui/Skeleton'

const TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
]

function StatusBadge({ status }) {
  const map = {
    pending: 'bg-beige/60 text-ink border-tan',
    approved: 'bg-cream text-brown border-tan',
    rejected: 'bg-beige/40 text-ink border-brown/40',
  }
  const labels = {
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
  }
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
        map[status] || map.pending
      }`}
    >
      {labels[status] || status}
    </span>
  )
}

function formatIstDate(ts) {
  return formatDateTimeIST(ts)
}

export default function WebsiteReviewsPage() {
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reviews, setReviews] = useState([])
  const rawStatus = searchParams.get('status')
  const activeStatus =
    rawStatus && ['pending', 'approved', 'rejected', 'ALL'].includes(rawStatus)
      ? rawStatus
      : 'pending'
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '')
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '')
  const [tabCounts, setTabCounts] = useState({ pending: 0, approved: 0, rejected: 0, all: 0 })
  const [selectedReview, setSelectedReview] = useState(null)
  const lastSelectedReviewRef = useRef(null)
  if (selectedReview) {
    lastSelectedReviewRef.current = selectedReview
  }
  const displayReview = selectedReview || lastSelectedReviewRef.current

  const setActiveStatus = (val) => {
    const next = new URLSearchParams(searchParams)
    if (!val) next.delete('status')
    else next.set('status', val)
    setSearchParams(next, { replace: false })
  }

  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize] = useState(20)
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const controllerRef = useRef(null)
  const busyRef = useRef(false)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  useEffect(() => {
    setCurrentPage(1)
  }, [activeStatus, debouncedSearch])

  const loadReviews = useCallback(async ({ silent = false } = {}) => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller

    if (!silent) {
      setLoading(true)
    }
    setError(null)
    try {
      const res = await api.getReviews({
        page: currentPage,
        pageSize,
        status: activeStatus,
        search: debouncedSearch,
        signal: controller.signal,
      })
      if (controllerRef.current !== controller) return
      setReviews(res.reviews)
      setTotalCount(res.totalCount)
      setTotalPages(res.totalPages)
      if (res.counts) setTabCounts(res.counts)
    } catch (err) {
      if (isAbortError(err) || controllerRef.current !== controller) return
      setError(formatErrorMessage(err, 'Failed to load customer reviews.'))
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setLoading(false)
      }
    }
  }, [currentPage, pageSize, activeStatus, debouncedSearch])

  useEffect(() => {
    loadReviews()
    return () => controllerRef.current?.abort()
  }, [loadReviews])

  useFocusAndSyncRefresh(
    () => loadReviews({ silent: true }),
    { pause: Boolean(busyId || confirmDeleteId || selectedReview) }
  )

  const handleModerate = async (reviewId, nextStatus) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusyId(reviewId)
    try {
      await api.updateReview(reviewId, { status: nextStatus })
      window.dispatchEvent(new Event('reviews:updated'))
      await loadReviews()
      const labelMap = {
        approved: 'Review approved and published.',
        rejected: 'Review rejected.',
        pending: 'Review moved to pending.',
      }
      toast.success(labelMap[nextStatus] || 'Review status updated.')
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to update review status.'))
    } finally {
      busyRef.current = false
      setBusyId(null)
    }
  }

  const handleDelete = async (reviewId) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusyId(reviewId)
    try {
      await api.deleteReview(reviewId)
      setConfirmDeleteId(null)
      window.dispatchEvent(new Event('reviews:updated'))
      await loadReviews()
      toast.success('Review deleted.')
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to delete review.'))
    } finally {
      busyRef.current = false
      setBusyId(null)
    }
  }

  const countForTab = (tabVal) => {
    if (tabVal === 'ALL') return tabCounts.all ?? 0
    return tabCounts[tabVal] ?? 0
  }

  const activeFilterParts = [
    activeStatus !== 'ALL'
      ? `Status: ${TABS.find((t) => t.value === activeStatus)?.label || activeStatus}`
      : '',
    debouncedSearch ? `"${debouncedSearch}"` : '',
  ].filter(Boolean)

  const handleClearFilters = () => {
    setSearchQuery('')
    setDebouncedSearch('')
    setSearchParams({ status: 'ALL' }, { replace: false })
  }

  return (
    <div className="space-y-6">
      <ListFilterHeader
        filterLabel={activeFilterParts.join(' · ')}
        onClearFilter={activeFilterParts.length > 0 ? handleClearFilters : undefined}
      />

      <div>
        <h1 className="font-display text-3xl font-bold text-ink tracking-tight">Customer Reviews</h1>
        <p className="text-sm text-ink-muted">
          Review, approve, reject, or delete customer submissions before they appear on the public website.
        </p>
      </div>

      {/* Tabs + Search */}
      <div className="bg-surface rounded-xl border border-beige p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((tab) => {
            const active = activeStatus === tab.value
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setActiveStatus(tab.value)}
                className={`inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-brown text-white border-brown'
                    : 'bg-cream text-ink border-beige hover:border-brown/40'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none ${
                    active ? 'bg-white/20 text-white' : 'bg-surface text-ink-muted'
                  }`}
                >
                  {countForTab(tab.value)}
                </span>
              </button>
            )
          })}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by customer name, review text, or private contact..."
            className="w-full pl-10 pr-10 py-2.5 min-h-[44px] rounded-xl border border-beige bg-cream/40 text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/20 focus:border-brown focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-ink-muted hover:text-brown cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <CardListSkeleton count={4} />
      ) : error ? (
        <div className="bg-beige/40 border border-brown/40 text-ink p-6 rounded-xl text-center space-y-3 font-medium">
          <p className="text-sm">{error}</p>
          <button
            type="button"
            onClick={loadReviews}
            className="px-4 py-2 min-h-[44px] rounded-xl bg-surface border border-beige hover:bg-cream text-ink text-sm font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : reviews.length === 0 ? (
        <div className="bg-surface border border-beige rounded-xl p-10 text-center space-y-2">
          <p className="font-display text-xl font-bold text-ink">No reviews in this view</p>
          <p className="text-sm text-ink-muted">
            {activeStatus === 'pending'
              ? 'All submitted reviews have been moderated.'
              : 'No matching reviews found.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((rev, idx) => {
            const busy = busyId === rev.id
            const confirmingDelete = confirmDeleteId === rev.id
            return (
              <div
                key={rev.id}
                onClick={(e) => {
                  if (e.target.closest('button, a')) return
                  setSelectedReview(rev)
                }}
                style={{ '--stagger-idx': idx }}
                className="admin-list-item admin-card-lift bg-surface rounded-xl border border-beige p-5 shadow-xs space-y-4 cursor-pointer hover:border-brown/40"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-lg font-bold text-ink">
                        {rev.customer_name}
                      </h3>
                      <StatusBadge status={rev.status} />
                      <div className="inline-flex items-center gap-0.5" aria-label={`${rev.rating} stars`}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-4 h-4 ${
                              s <= rev.rating ? 'fill-tan text-tan' : 'text-beige'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                      <span>Submitted: {formatIstDate(rev.created_at)}</span>
                      {rev.contact_info && (
                        <span>
                          · Private contact: <strong className="text-ink">{rev.contact_info}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-sm text-ink leading-relaxed whitespace-pre-line bg-cream/50 border border-beige/70 rounded-xl p-3.5">
                  {rev.review_text}
                </p>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {rev.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(rev.id, 'approved')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      Approve &amp; Publish
                    </button>
                  )}
                  {rev.status !== 'rejected' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(rev.id, 'rejected')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl border border-tan bg-beige/60 hover:bg-beige text-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                      Reject
                    </button>
                  )}
                  {rev.status !== 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(rev.id, 'pending')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-beige bg-cream hover:bg-beige/40 text-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
                      Move to Pending
                    </button>
                  )}

                  {confirmingDelete ? (
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(rev.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {busy ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-2 min-h-[44px] rounded-xl border border-beige bg-surface text-xs font-semibold text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(rev.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-brown/35 bg-beige/40 hover:bg-beige/60 text-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            )
          })}

          {totalPages > 1 && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalCount}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          )}
        </div>
      )}

      <Modal
        open={Boolean(selectedReview)}
        onClose={() => setSelectedReview(null)}
        ariaLabel={displayReview ? `Review by ${displayReview.customer_name}` : 'Review details'}
        maxWidthClass="max-w-lg"
        panelClassName="bg-surface border-beige p-5 sm:p-6 space-y-4"
      >
        {displayReview && (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-beige pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl font-bold text-ink">
                    {displayReview.customer_name}
                  </h2>
                  <StatusBadge status={displayReview.status} />
                </div>
                <p className="text-xs text-ink-muted mt-0.5">
                  Submitted {formatIstDate(displayReview.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReview(null)}
                aria-label="Close review detail"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-1" aria-label={`${displayReview.rating} stars`}>
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={`w-4 h-4 ${
                    s <= displayReview.rating ? 'fill-tan text-tan' : 'text-beige'
                  }`}
                />
              ))}
            </div>
            {displayReview.contact_info && (
              <p className="text-xs text-ink-muted">
                Private contact: <strong className="text-ink">{displayReview.contact_info}</strong>
              </p>
            )}
            <p className="text-sm text-ink leading-relaxed whitespace-pre-line bg-cream/60 border border-beige rounded-xl p-3.5">
              {displayReview.review_text}
            </p>
          </>
        )}
      </Modal>
    </div>
  )
}
