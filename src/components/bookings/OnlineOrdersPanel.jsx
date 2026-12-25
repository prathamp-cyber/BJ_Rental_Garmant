import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Check, X, ExternalLink, Loader2, RefreshCw, Search, QrCode } from 'lucide-react'
import { api, photoUrl } from '../../lib/api'
import { formatDateIST } from '../../lib/dates'
import { formatErrorMessage, isAbortError } from '../../lib/httpClient'
import { useFocusAndSyncRefresh } from '../../lib/sync'
import { useToast } from '../../lib/ToastContext'
import { TableRowsSkeleton } from '../ui/Skeleton'

function formatRupees(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function formatDateTime(value) {
  return formatDateIST(value)
}

const STATUS_META = {
  pending_verification: {
    label: 'Pending Verification',
    cls: 'bg-beige/60 text-ink border-tan',
  },
  verified: {
    label: 'Verified',
    cls: 'bg-cream text-brown border-tan',
  },
  rejected: {
    label: 'Rejected',
    cls: 'bg-beige/40 text-ink border-brown/40',
  },
}

export default function OnlineOrdersPanel({ onCountChange }) {
  const toast = useToast()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [busyId, setBusyId] = useState(null)
  const controllerRef = useRef(null)
  const busyRef = useRef(false)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 250)
    return () => clearTimeout(t)
  }, [searchQuery])

  const loadOrders = useCallback(async ({ silent = false } = {}) => {
    if (controllerRef.current) controllerRef.current.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    if (!silent) {
      setLoading(true)
    }
    setError(null)
    try {
      const [res, pendingCount] = await Promise.all([
        api.getOrders({
          page: 1,
          pageSize: 50,
          status: statusFilter,
          search: debouncedSearch,
          signal: controller.signal,
        }),
        api.getPendingOrdersCount({ signal: controller.signal }).catch(() => 0),
      ])
      if (controllerRef.current !== controller) return
      setOrders(res.orders || [])
      onCountChange?.(pendingCount)
    } catch (err) {
      if (!isAbortError(err)) {
        setError(formatErrorMessage(err, 'Failed to load online QR orders.'))
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setLoading(false)
      }
    }
  }, [statusFilter, debouncedSearch, onCountChange])

  useEffect(() => {
    loadOrders()
    return () => controllerRef.current?.abort()
  }, [loadOrders])

  useFocusAndSyncRefresh(
    () => loadOrders({ silent: true }),
    { pause: Boolean(busyId) }
  )

  const handleStatusUpdate = async (order, nextStatus) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusyId(order.id)
    try {
      const updated = await api.updateOrderStatus(order.id, {
        payment_status: nextStatus,
      })
      setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)))
      const pending = await api.getPendingOrdersCount().catch(() => 0)
      onCountChange?.(pending)
      toast.success(
        nextStatus === 'verified'
          ? `Order ${order.order_no} marked Verified.`
          : `Order ${order.order_no} marked Rejected and stock restored.`
      )
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to update order payment status.'))
    } finally {
      busyRef.current = false
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-surface p-4 rounded-xl border border-beige shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by order #, customer, phone, UPI ref..."
            className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-sm text-ink border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter online orders by payment status"
          className="px-3.5 py-2.5 min-h-[44px] text-sm border border-beige rounded-xl bg-surface text-ink font-medium"
        >
          <option value="ALL">All Payment Statuses</option>
          <option value="pending_verification">Pending Verification</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
        </select>
        <button
          type="button"
          onClick={loadOrders}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface hover:bg-beige/40 text-sm font-semibold text-ink cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl text-sm font-medium">
          {error}
        </div>
      )}

      {loading && orders.length === 0 ? (
        <TableRowsSkeleton rows={4} />
      ) : orders.length === 0 ? (
        <div className="bg-surface border border-beige rounded-xl p-10 text-center space-y-2">
          <QrCode className="w-8 h-8 text-ink-muted mx-auto" />
          <p className="text-sm font-semibold text-ink">No online QR orders found</p>
          <p className="text-xs text-ink-muted">
            Orders placed via the Buy Now QR checkout will appear here for manual verification.
          </p>
        </div>
      ) : (
        <div className="bg-surface border border-beige rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-beige bg-cream/70 text-xs text-ink-muted uppercase tracking-wider">
                  <th className="py-3 px-4 font-semibold">Order</th>
                  <th className="py-3 px-4 font-semibold">Customer</th>
                  <th className="py-3 px-4 font-semibold">Item &amp; Size</th>
                  <th className="py-3 px-4 font-semibold">UPI Reference</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige">
                {orders.map((order) => {
                  const meta = STATUS_META[order.payment_status] || STATUS_META.pending_verification
                  const isBusy = busyId === order.id
                  return (
                    <tr key={order.id} className="hover:bg-cream/50">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-brown text-xs">
                          {order.order_no}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {formatDateTime(order.created_at)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-ink">{order.customer_name}</div>
                        <div className="text-xs text-ink-muted">{order.customer_phone}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-ink">{order.piece_name}</div>
                        <div className="text-xs text-ink-muted">Size: {order.selected_size}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs text-ink">{order.upi_reference_id}</div>
                        {order.payment_screenshot_url && (
                          <a
                            href={photoUrl(order.payment_screenshot_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-brown hover:underline mt-0.5"
                          >
                            <span>View screenshot</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                        {formatRupees(order.total_amount)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.cls}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {order.payment_status !== 'verified' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleStatusUpdate(order, 'verified')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brown hover:bg-brown-mid text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              Verify
                            </button>
                          )}
                          {order.payment_status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleStatusUpdate(order, 'rejected')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brown/40 bg-beige/40 hover:bg-beige/60 text-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
                              Reject
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
