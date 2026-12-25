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
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useToast } from '../lib/ToastContext'
import Pagination from '../components/ui/Pagination'
import ListFilterHeader from '../components/ui/ListFilterHeader'

const TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
]

function StatusBadge({ status }) {
  const map = {
    pending: 'bg-amber-50 text-amber-800 border-amber-200',
    approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    rejected: 'bg-ivory-soft text-maroon-deep border-maroon/40',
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
  if (!ts) return '—'
  try {
    return new Date(ts).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  } catch {
    return ts
  }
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

  const loadReviews = useCallback(async () => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller

    setLoading(true)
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
      <div className="bg-surface rounded-xl border border-sand p-4 shadow-xs space-y-4">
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
                    ? 'bg-maroon text-white border-maroon'
                    : 'bg-ivory text-ink border-sand hover:border-maroon/40'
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
            className="w-full pl-10 pr-10 py-2.5 min-h-[44px] rounded-xl border border-sand bg-ivory/40 text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/20 focus:border-maroon focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-ink-muted hover:text-maroon cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center">
          <RefreshCw className="w-8 h-8 animate-spin text-maroon mx-auto mb-3" />
          <p className="text-sm text-ink-muted">Loading reviews...</p>
        </div>
      ) : error ? (
        <div className="bg-ivory-soft border border-maroon/40 text-ink p-6 rounded-xl text-center space-y-3 font-medium">
          <p className="text-sm">{error}</p>
          <button
            type="button"
            onClick={loadReviews}
            className="px-4 py-2 min-h-[44px] rounded-xl bg-surface border border-sand hover:bg-ivory text-ink text-sm font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : reviews.length === 0 ? (
        <div className="bg-surface border border-sand rounded-xl p-10 text-center space-y-2">
          <p className="font-display text-xl font-bold text-ink">No reviews in this view</p>
          <p className="text-sm text-ink-muted">
            {activeStatus === 'pending'
              ? 'All submitted reviews have been moderated.'
              : 'No matching reviews found.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => {
            const busy = busyId === rev.id
            const confirmingDelete = confirmDeleteId === rev.id
            return (
              <div
                key={rev.id}
                onClick={(e) => {
                  if (e.target.closest('button, a')) return
                  setSelectedReview(rev)
                }}
                className="bg-surface rounded-xl border border-sand p-5 shadow-xs space-y-4 cursor-pointer hover:border-maroon/40 transition-colors"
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
                              s <= rev.rating ? 'fill-gold text-gold' : 'text-sand'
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

                <p className="text-sm text-ink leading-relaxed whitespace-pre-line bg-ivory/50 border border-sand/70 rounded-xl p-3.5">
                  {rev.review_text}
                </p>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {rev.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(rev.id, 'approved')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Approve &amp; Publish
                    </button>
                  )}
                  {rev.status !== 'rejected' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(rev.id, 'rejected')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                  )}
                  {rev.status !== 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(rev.id, 'pending')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-sand bg-ivory hover:bg-ivory-soft text-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <Clock className="w-4 h-4" />
                      Move to Pending
                    </button>
                  )}

                  {confirmingDelete ? (
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(rev.id)}
                        className="px-3.5 py-2 min-h-[44px] rounded-xl bg-maroon-deep hover:bg-maroon text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-2 min-h-[44px] rounded-xl border border-sand bg-surface text-xs font-semibold text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(rev.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-maroon/35 bg-ivory-soft hover:bg-sand/60 text-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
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
              totalCount={totalCount}
              onPageChange={setCurrentPage}
            />
          )}
        </div>
      )}

      {selectedReview && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-ink/60 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedReview(null)}
        >
          <div
            className="w-full max-w-lg bg-surface rounded-2xl border border-sand shadow-2xl p-6 space-y-4 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-sand pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl font-bold text-ink">
                    {selectedReview.customer_name}
                  </h2>
                  <StatusBadge status={selectedReview.status} />
                </div>
                <p className="text-xs text-ink-muted mt-0.5">
                  Submitted {formatIstDate(selectedReview.created_at)}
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
            <div className="flex items-center gap-1" aria-label={`${selectedReview.rating} stars`}>
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={`w-4 h-4 ${
                    s <= selectedReview.rating ? 'fill-gold text-gold' : 'text-sand'
                  }`}
                />
              ))}
            </div>
            {selectedReview.contact_info && (
              <p className="text-xs text-ink-muted">
                Private contact: <strong className="text-ink">{selectedReview.contact_info}</strong>
              </p>
            )}
            <p className="text-sm text-ink leading-relaxed whitespace-pre-line bg-ivory/60 border border-sand rounded-xl p-3.5">
              {selectedReview.review_text}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
