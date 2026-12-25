import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Search,
  RefreshCw,
  AlertCircle,
  MessageSquare,
  Phone,
  ExternalLink,
  Save,
  Loader2,
  Shirt,
  X,
} from 'lucide-react'
import { api, photoUrl } from '../lib/api'
import { formatDateTimeIST } from '../lib/dates'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import Pagination from '../components/ui/Pagination'
import ListFilterHeader from '../components/ui/ListFilterHeader'
import Modal from '../components/ui/Modal'
import { TableRowsSkeleton } from '../components/ui/Skeleton'

const TABS = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'closed', label: 'Closed' },
  { value: 'ALL', label: 'All' },
]

const INTENT_FILTERS = [
  { value: 'ALL', label: 'All Intents' },
  { value: 'buy', label: 'Buy' },
  { value: 'rent', label: 'Rent' },
  { value: 'general', label: 'General' },
]

function IntentBadge({ intent }) {
  if (!intent) return null
  const map = {
    buy: { label: 'Buy', cls: 'bg-cream text-brown border-tan' },
    rent: { label: 'Rent', cls: 'bg-beige text-ink border-tan/50' },
    general: { label: 'General', cls: 'bg-beige/40 text-ink-muted border-beige' },
  }
  const cfg = map[intent] || map.general
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${cfg.cls}`}>
      {cfg.label}
    </span>
  )
}

function isValidIndianMobile(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '')
  return /^[6-9]\d{9}$/.test(digits) ? digits : null
}

function formatIstTimestamp(ts) {
  return formatDateTimeIST(ts)
}

export default function WebsiteEnquiriesPage() {
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [enquiries, setEnquiries] = useState([])
  const rawStatus = searchParams.get('status')
  const activeStatus =
    rawStatus && ['new', 'contacted', 'closed', 'ALL'].includes(rawStatus) ? rawStatus : 'new'
  const intentFilter = searchParams.get('intent') || 'ALL'
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '')
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '')
  const [tabCounts, setTabCounts] = useState({ new: 0, contacted: 0, closed: 0, ALL: 0 })
  const [selectedEnquiry, setSelectedEnquiry] = useState(null)
  const lastSelectedEnquiryRef = useRef(null)
  if (selectedEnquiry) {
    lastSelectedEnquiryRef.current = selectedEnquiry
  }
  const displayEnquiry = selectedEnquiry || lastSelectedEnquiryRef.current

  const updateUrlParams = useCallback(
    (updates) => {
      const next = new URLSearchParams(searchParams)
      for (const [key, val] of Object.entries(updates)) {
        if (!val) next.delete(key)
        else next.set(key, val)
      }
      setSearchParams(next, { replace: false })
    },
    [searchParams, setSearchParams]
  )

  const setActiveStatus = (val) => updateUrlParams({ status: val })
  const setIntentFilter = (val) => updateUrlParams({ intent: val === 'ALL' ? '' : val })

  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize] = useState(20)
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [countsError, setCountsError] = useState(null)

  const [noteDrafts, setNoteDrafts] = useState({})
  const [savingId, setSavingId] = useState(null)
  const enquiriesControllerRef = useRef(null)
  const countsControllerRef = useRef(null)
  const savingIdRef = useRef(null)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  useEffect(() => {
    setCurrentPage(1)
  }, [activeStatus, intentFilter, debouncedSearch])

  const loadCounts = useCallback(async () => {
    if (countsControllerRef.current) {
      countsControllerRef.current.abort()
    }
    const controller = new AbortController()
    countsControllerRef.current = controller
    setCountsError(null)

    try {
      const [newRes, contactedRes, closedRes] = await Promise.all([
        api.getEnquiries({ status: 'new', pageSize: 1, signal: controller.signal }),
        api.getEnquiries({ status: 'contacted', pageSize: 1, signal: controller.signal }),
        api.getEnquiries({ status: 'closed', pageSize: 1, signal: controller.signal }),
      ])
      if (countsControllerRef.current !== controller) return
      const n = newRes.totalCount || 0
      const c = contactedRes.totalCount || 0
      const cl = closedRes.totalCount || 0
      setTabCounts({ new: n, contacted: c, closed: cl, ALL: n + c + cl })
    } catch (err) {
      if (isAbortError(err) || countsControllerRef.current !== controller) return
      setCountsError(formatErrorMessage(err, 'Could not load enquiry tab counts.'))
    } finally {
      if (countsControllerRef.current === controller) {
        countsControllerRef.current = null
      }
    }
  }, [])

  const loadEnquiries = useCallback(async ({ silent = false } = {}) => {
    if (enquiriesControllerRef.current) {
      enquiriesControllerRef.current.abort()
    }
    const controller = new AbortController()
    enquiriesControllerRef.current = controller

    if (!silent) {
      setLoading(true)
    }
    setError(null)
    try {
      const res = await api.getEnquiries({
        page: currentPage,
        pageSize,
        status: activeStatus,
        intent: intentFilter,
        search: debouncedSearch,
        signal: controller.signal,
      })
      if (enquiriesControllerRef.current !== controller) return
      setEnquiries(res.enquiries)
      setTotalCount(res.totalCount)
      setTotalPages(res.totalPages)

      setNoteDrafts((prev) => {
        const next = { ...prev }
        res.enquiries.forEach((item) => {
          if (!silent || next[item.id] === undefined) {
            next[item.id] = item.admin_note ?? ''
          }
        })
        return next
      })
    } catch (err) {
      if (isAbortError(err) || enquiriesControllerRef.current !== controller) return
      setError(formatErrorMessage(err, 'Failed to load customer enquiries.'))
    } finally {
      if (enquiriesControllerRef.current === controller) {
        enquiriesControllerRef.current = null
        setLoading(false)
      }
    }
  }, [currentPage, pageSize, activeStatus, intentFilter, debouncedSearch])

  useEffect(() => {
    loadEnquiries()
    loadCounts()
    return () => {
      if (enquiriesControllerRef.current) enquiriesControllerRef.current.abort()
      if (countsControllerRef.current) countsControllerRef.current.abort()
    }
  }, [loadEnquiries, loadCounts])

  useFocusAndSyncRefresh(
    () => {
      loadEnquiries({ silent: true })
      loadCounts()
    },
    { pause: Boolean(savingId || selectedEnquiry) }
  )

  const handleStatusChange = async (enquiry, nextStatus) => {
    if (enquiry.status === nextStatus || savingIdRef.current === enquiry.id) return
    savingIdRef.current = enquiry.id
    setSavingId(enquiry.id)
    try {
      await api.updateEnquiry(enquiry.id, { status: nextStatus })
      await Promise.all([loadEnquiries(), loadCounts()])
      window.dispatchEvent(new CustomEvent('enquiries:updated'))
      toast.success(`Enquiry marked as ${nextStatus}.`)
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to update enquiry status.'))
    } finally {
      savingIdRef.current = null
      setSavingId(null)
    }
  }

  const handleSaveNote = async (enquiry) => {
    if (savingIdRef.current === enquiry.id) return
    savingIdRef.current = enquiry.id
    setSavingId(enquiry.id)
    try {
      const updated = await api.updateEnquiry(enquiry.id, {
        admin_note: (noteDrafts[enquiry.id] ?? '').trim() || null,
      })
      setEnquiries((prev) => prev.map((e) => (e.id === enquiry.id ? updated : e)))
      toast.success('Internal note saved.')
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to save internal note.'))
    } finally {
      savingIdRef.current = null
      setSavingId(null)
    }
  }

  const renderPhoneActions = (phone) => {
    const valid10 = isValidIndianMobile(phone)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={`tel:${valid10 ? `+91${valid10}` : phone}`}
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-brown hover:underline"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>{phone}</span>
        </a>
        {valid10 && (
          <a
            href={`https://wa.me/91${valid10}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-3 py-2 min-h-[44px] rounded-md bg-cream text-brown border border-tan hover:bg-beige/50 text-xs font-semibold"
          >
            WhatsApp
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    )
  }

  const renderLinkedPiece = (piece) => {
    if (!piece) {
      return <span className="text-xs text-ink-muted italic">General shop enquiry</span>
    }
    return (
      <Link
        to={`/admin/inventory/${piece.id}`}
        className="inline-flex items-center gap-2 px-3 py-2 min-h-[44px] rounded-lg bg-beige/40 hover:bg-cream border border-beige hover:border-tan transition-colors group max-w-full"
      >
        {piece.photo_url ? (
          <img
            src={photoUrl(piece.photo_url, 120)}
            alt={piece.name || 'Piece'}
            className="w-7 h-7 rounded object-cover flex-shrink-0"
          />
        ) : (
          <Shirt className="w-4 h-4 text-brown flex-shrink-0" />
        )}
        <span className="text-xs font-semibold text-ink group-hover:text-brown truncate">
          {piece.name || 'View garment'}
        </span>
      </Link>
    )
  }

  const activeFilterParts = [
    activeStatus !== 'ALL'
      ? `Status: ${TABS.find((t) => t.value === activeStatus)?.label || activeStatus}`
      : '',
    intentFilter !== 'ALL' ? `Intent: ${intentFilter}` : '',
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

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink tracking-tight">
            Customer Enquiries
          </h1>
          <p className="text-sm text-ink-muted">
            Follow up on showroom callbacks and garment enquiries submitted on the website.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            loadEnquiries()
            loadCounts()
          }}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-surface hover:bg-beige/40 border border-beige text-ink font-semibold text-sm rounded-xl shadow-xs disabled:opacity-50 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-brown' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Tabs, Intent Filter & Search */}
      <div className="bg-surface p-4 rounded-xl border border-beige shadow-sm space-y-3">
        <div className="space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between gap-4">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Enquiry status filter">
            {TABS.map((tab) => {
              const active = activeStatus === tab.value
              const count = tabCounts[tab.value] ?? 0
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveStatus(tab.value)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-brown text-white shadow-xs'
                      : 'bg-beige/40 text-ink-muted hover:text-ink hover:bg-cream'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none ${
                      active ? 'bg-white/20 text-white' : 'bg-surface text-ink border border-beige'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, garment..."
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-base lg:text-sm text-ink border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-beige/60">
          <span className="text-xs font-semibold text-ink-muted mr-1">Intent:</span>
          {INTENT_FILTERS.map((chip) => {
            const active = intentFilter === chip.value
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => setIntentFilter(chip.value)}
                className={`px-3 py-1.5 min-h-[34px] rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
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

      {countsError && (
        <div role="alert" className="bg-beige/60 border border-tan text-ink px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-ink" />
            <span>{countsError}</span>
          </div>
          <button
            type="button"
            onClick={loadCounts}
            className="px-3 py-1 bg-beige/60 hover:bg-beige/60 border border-tan text-ink rounded-lg font-semibold cursor-pointer flex-shrink-0"
          >
            Retry counts
          </button>
        </div>
      )}

      {/* List / Table */}
      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : error ? (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={loadEnquiries}
            className="px-3.5 py-1.5 bg-surface border border-beige hover:bg-cream rounded-lg text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : enquiries.length === 0 ? (
        <div className="bg-surface rounded-xl border border-beige p-10 text-center max-w-md mx-auto">
          <div className="w-12 h-12 rounded-full bg-cream text-brown flex items-center justify-center mx-auto mb-3">
            <MessageSquare className="w-6 h-6" />
          </div>
          <h3 className="font-display text-xl font-bold text-ink">No enquiries found</h3>
          <p className="text-sm text-ink-muted mt-1">
            {debouncedSearch
              ? 'Try clearing your search query.'
              : activeStatus === 'new'
                ? 'No new unread website enquiries at the moment.'
                : 'No enquiries match this status tab.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Stacked Cards (< md) */}
          <div className="space-y-4 md:hidden">
            {enquiries.map((enq, idx) => (
              <div
                key={enq.id}
                onClick={(e) => {
                  if (e.target.closest('button, a, select, textarea, input')) return
                  setSelectedEnquiry(enq)
                }}
                style={{ '--stagger-idx': idx }}
                className="admin-list-item admin-card-lift bg-surface rounded-xl border border-beige p-4 shadow-sm space-y-3 cursor-pointer hover:border-brown/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-bold text-ink text-base">{enq.name}</h3>
                      <IntentBadge intent={enq.intent} />
                    </div>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      {formatIstTimestamp(enq.created_at)}
                    </p>
                  </div>
                  <select
                    aria-label={`Status for ${enq.name}`}
                    value={enq.status}
                    disabled={savingId === enq.id}
                    onChange={(e) => handleStatusChange(enq, e.target.value)}
                    className="px-3 py-2 min-h-[44px] rounded-lg border border-beige bg-cream text-base lg:text-xs font-semibold text-ink cursor-pointer"
                  >
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                {renderPhoneActions(enq.phone)}

                <div>{renderLinkedPiece(enq.piece)}</div>

                {enq.message && (
                  <p className="text-sm text-ink bg-cream/70 border border-beige rounded-lg p-3 leading-relaxed">
                    {enq.message}
                  </p>
                )}

                <div className="space-y-2 pt-1">
                  <textarea
                    rows={2}
                    value={noteDrafts[enq.id] ?? ''}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [enq.id]: e.target.value }))
                    }
                    placeholder="Internal staff note..."
                    className="w-full px-3 py-2 rounded-lg border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/20 focus:border-brown focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveNote(enq)}
                      disabled={savingId === enq.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-lg bg-cream hover:bg-brown text-brown hover:text-white border border-tan text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {savingId === enq.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Save Note
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block bg-surface rounded-xl border border-beige shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-beige/40 border-b border-beige text-xs font-bold uppercase tracking-wider text-ink-muted">
                    <th className="py-3.5 px-4">Customer</th>
                    <th className="py-3.5 px-4">Garment & Message</th>
                    <th className="py-3.5 px-4">Received</th>
                    <th className="py-3.5 px-4 w-40">Status</th>
                    <th className="py-3.5 px-4 w-72">Internal Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-beige text-sm">
                  {enquiries.map((enq) => (
                    <tr
                      key={enq.id}
                      onClick={(e) => {
                        if (e.target.closest('button, a, select, textarea, input')) return
                        setSelectedEnquiry(enq)
                      }}
                      className="hover:bg-cream/40 align-top cursor-pointer transition-colors"
                    >
                      <td className="py-4 px-4 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-ink">{enq.name}</span>
                          <IntentBadge intent={enq.intent} />
                        </div>
                        {renderPhoneActions(enq.phone)}
                      </td>
                      <td className="py-4 px-4 space-y-2 max-w-md">
                        <div>{renderLinkedPiece(enq.piece)}</div>
                        {enq.message ? (
                          <p className="text-xs sm:text-sm text-ink leading-relaxed">{enq.message}</p>
                        ) : (
                          <span className="text-xs text-ink-muted italic">
                            Callback requested (no message)
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs text-ink-muted whitespace-nowrap">
                        {formatIstTimestamp(enq.created_at)}
                      </td>
                      <td className="py-4 px-4">
                        <select
                          aria-label={`Status for ${enq.name}`}
                          value={enq.status}
                          disabled={savingId === enq.id}
                          onChange={(e) => handleStatusChange(enq, e.target.value)}
                          className="w-full px-2.5 py-2 min-h-[44px] rounded-lg border border-beige bg-surface text-base lg:text-xs font-semibold text-ink focus:ring-2 focus:ring-brown/20 focus:border-brown focus:outline-none cursor-pointer"
                        >
                          <option value="new">New</option>
                          <option value="contacted">Contacted</option>
                          <option value="closed">Closed</option>
                        </select>
                      </td>
                      <td className="py-4 px-4 space-y-2">
                        <textarea
                          rows={2}
                          value={noteDrafts[enq.id] ?? ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [enq.id]: e.target.value }))
                          }
                          placeholder="Add note..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-beige text-base lg:text-xs text-ink focus:ring-2 focus:ring-brown/20 focus:border-brown focus:outline-none"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveNote(enq)}
                            disabled={savingId === enq.id}
                            className="inline-flex items-center gap-1 px-3 py-2 min-h-[44px] rounded-lg bg-cream hover:bg-brown text-brown hover:text-white border border-tan text-xs font-semibold transition-colors cursor-pointer"
                          >
                            {savingId === enq.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Save className="w-3 h-3" />
                            )}
                            Save
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalCount}
            pageSize={pageSize}
            onPageChange={(p) => {
              if (p >= 1 && p <= totalPages) setCurrentPage(p)
            }}
            loading={loading}
          />
        </>
      )}

      <Modal
        open={Boolean(selectedEnquiry)}
        onClose={() => setSelectedEnquiry(null)}
        ariaLabel={displayEnquiry ? `Enquiry from ${displayEnquiry.name}` : 'Enquiry details'}
        maxWidthClass="max-w-lg"
        panelClassName="bg-surface border-beige p-5 sm:p-6 space-y-4"
      >
        {displayEnquiry && (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-beige pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl font-bold text-ink">{displayEnquiry.name}</h2>
                  <IntentBadge intent={displayEnquiry.intent} />
                </div>
                <p className="text-xs text-ink-muted mt-0.5">
                  Received {formatIstTimestamp(displayEnquiry.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEnquiry(null)}
                aria-label="Close enquiry detail"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderPhoneActions(displayEnquiry.phone)}
            <div>{renderLinkedPiece(displayEnquiry.piece)}</div>
            <div className="bg-cream/70 border border-beige rounded-xl p-3.5 text-sm text-ink leading-relaxed">
              {displayEnquiry.message || 'Callback requested (no message).'}
            </div>
            {displayEnquiry.admin_note && (
              <div className="text-xs text-ink-muted">
                <span className="font-bold text-ink">Staff note:</span> {displayEnquiry.admin_note}
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  )
}
