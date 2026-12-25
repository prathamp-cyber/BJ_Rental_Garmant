import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Check,
  IndianRupee,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { api } from '../../lib/api'
import { formatErrorMessage } from '../../lib/httpClient'
import { useToast } from '../../lib/ToastContext'
import { createClientIdempotencyKey, formatBillInr } from '../../lib/billShare'

const PAYMENT_MODES = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank' },
]

export function PaymentActionDrawer({ booking, onUpdated, onClose }) {
  const toast = useToast()
  const fin = booking.financials || {}
  const isRental = booking.kind === 'rent' || booking.kind === 'mixed'
  const balanceDue = Number(fin.balance_due || 0)
  const pendingDeposit = isRental
    ? Math.max(0, Number(fin.deposit_expected || 0) - Number(fin.deposit_held || 0))
    : 0

  const [target, setTarget] = useState(balanceDue > 0 ? 'charges' : 'deposit')
  const maxAmount = target === 'deposit' ? pendingDeposit : balanceDue

  const [amount, setAmount] = useState(maxAmount > 0 ? String(maxAmount) : '')
  const [method, setMethod] = useState('upi')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)
  const lockRef = useRef(false)
  const idemKeyRef = useRef(createClientIdempotencyKey('pay'))

  useEffect(() => {
    setAmount(maxAmount > 0 ? String(maxAmount) : '')
    setErrorMsg(null)
    idemKeyRef.current = createClientIdempotencyKey('pay')
  }, [target, maxAmount])

  const parsedAmount = Number(amount || 0)
  const isValidAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= maxAmount + 0.001

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (lockRef.current) return
    if (maxAmount <= 0) {
      setErrorMsg('No payable balance remains on this target.')
      return
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Enter an amount greater than ₹0.')
      return
    }
    if (parsedAmount > maxAmount + 0.001) {
      setErrorMsg(`Amount cannot exceed ${formatBillInr(maxAmount)}.`)
      return
    }

    lockRef.current = true
    setSubmitting(true)
    setErrorMsg(null)
    try {
      await api.addBookingPayment(booking.id, {
        direction: 'in',
        purpose: target === 'deposit' ? 'deposit' : isRental ? 'rent' : 'other',
        amount: Number(parsedAmount.toFixed(2)),
        method,
        note: note.trim() || null,
        idempotency_key: idemKeyRef.current,
      })
      toast.success(`Recorded ${formatBillInr(parsedAmount)} via ${method.toUpperCase()}.`)
      await onUpdated(booking.id, 'payment')
      onClose()
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to record payment.')
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      lockRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="admin-list-item mt-3 pt-3 border-t border-beige bg-cream/70 rounded-xl p-3.5 sm:p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
          <IndianRupee className="w-4 h-4 text-brown" />
          Record Payment
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface cursor-pointer"
          aria-label="Close payment form"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {isRental && balanceDue > 0 && pendingDeposit > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTarget('charges')}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border text-left cursor-pointer transition-colors ${
              target === 'charges'
                ? 'bg-brown text-white border-brown'
                : 'bg-surface text-ink border-beige hover:bg-beige/40'
            }`}
          >
            Bill Balance ({formatBillInr(balanceDue)})
          </button>
          <button
            type="button"
            onClick={() => setTarget('deposit')}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border text-left cursor-pointer transition-colors ${
              target === 'deposit'
                ? 'bg-brown text-white border-brown'
                : 'bg-surface text-ink border-beige hover:bg-beige/40'
            }`}
          >
            Deposit ({formatBillInr(pendingDeposit)})
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-beige/40 border border-brown/40 px-3 py-2 text-xs font-semibold text-ink"
        >
          <AlertCircle className="w-4 h-4 text-brown shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label className="font-semibold text-ink">Amount (₹)</label>
            <span className="text-ink-muted">Max: {formatBillInr(maxAmount)}</span>
          </div>
          <input
            type="number"
            min="1"
            max={maxAmount > 0 ? maxAmount : undefined}
            step="1"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value)
              setErrorMsg(null)
            }}
            className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brown/20"
            autoFocus
          />
          {maxAmount > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAmount(String(maxAmount))}
                className="px-2 py-1 rounded-md bg-surface border border-beige text-[11px] font-semibold text-ink hover:bg-beige/40 cursor-pointer"
              >
                Full {formatBillInr(maxAmount)}
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(Math.round(maxAmount / 2)))}
                className="px-2 py-1 rounded-md bg-surface border border-beige text-[11px] font-semibold text-ink hover:bg-beige/40 cursor-pointer"
              >
                50% ({formatBillInr(Math.round(maxAmount / 2))})
              </button>
            </div>
          )}
        </div>

        <div className="sm:col-span-4 space-y-1.5">
          <label className="block text-xs font-semibold text-ink">Payment Mode</label>
          <div className="grid grid-cols-2 gap-1.5">
            {PAYMENT_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMethod(m.value)}
                className={`px-2.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  method === m.value
                    ? 'bg-brown text-white border-brown'
                    : 'bg-surface text-ink border-beige hover:bg-beige/40'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="sm:col-span-3 space-y-1.5">
          <label className="block text-xs font-semibold text-ink">Note</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional"
            className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-2 min-h-[40px] rounded-xl border border-beige bg-surface text-xs font-semibold text-ink hover:bg-beige/40 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting || !isValidAmount}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          Save Payment
        </button>
      </div>
    </form>
  )
}

export function ReturnActionDrawer({ booking, shopSettings, onUpdated, onClose }) {
  const toast = useToast()
  const fin = booking.financials || {}
  const openItems = useMemo(
    () =>
      (booking.items || []).filter(
        (it) => (it.item_kind || 'rent') === 'rent' && it.status === 'picked_up'
      ),
    [booking.items]
  )
  const previousReturned = useMemo(
    () =>
      (booking.items || []).filter(
        (it) => (it.item_kind || 'rent') === 'rent' && it.status === 'returned'
      ),
    [booking.items]
  )

  const overdueDays = Number(fin.overdue_days || 0)
  const graceDays = Number(shopSettings?.late_fee_grace_days || 0)
  const perDayFee = Number(booking.late_fee_per_day ?? shopSettings?.late_fee_per_day ?? 0)
  const defaultLateFee =
    Number(booking.late_fee_charged || 0) > 0
      ? Number(booking.late_fee_charged || 0)
      : Math.max(0, overdueDays - graceDays) * perDayFee
  const depositHeld = Number(fin.deposit_held || 0)

  const [itemStates, setItemStates] = useState(() =>
    openItems.map((it) => ({
      piece_id: it.piece_id,
      name: it.piece?.name || 'Garment',
      sku: it.piece?.sku || '',
      returned: true,
      condition_on_return: it.condition_on_return || 'Clean / Good',
      damage_charge: String(Number(it.damage_charge || 0)),
      damage_note: it.damage_note || '',
    }))
  )
  const [lateFeeInput, setLateFeeInput] = useState(String(defaultLateFee))
  const [sendToCleaning, setSendToCleaning] = useState(false)

  const selectedItems = itemStates.filter((r) => r.returned)
  const incrementalDamage = selectedItems.reduce(
    (sum, r) => sum + Math.max(0, Number(r.damage_charge || 0)),
    0
  )
  const lateFeeDelta = Math.max(0, Number(lateFeeInput || 0) - Number(booking.late_fee_charged || 0))
  const suggestedRefund = Math.max(
    0,
    Number((depositHeld - incrementalDamage - lateFeeDelta).toFixed(2))
  )

  const [refundAmount, setRefundAmount] = useState(String(suggestedRefund))
  const [refundEdited, setRefundEdited] = useState(false)
  const [refundMethod, setRefundMethod] = useState('cash')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)
  const lockRef = useRef(false)

  useEffect(() => {
    if (!refundEdited) {
      setRefundAmount(String(suggestedRefund))
    }
  }, [suggestedRefund, refundEdited])

  const parsedRefund = Number(refundAmount || 0)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (lockRef.current) return
    if (selectedItems.length === 0) {
      setErrorMsg('Select at least one rented item to mark returned.')
      return
    }
    if (parsedRefund < 0 || parsedRefund > depositHeld + 0.001) {
      setErrorMsg(`Deposit refund cannot exceed held deposit (${formatBillInr(depositHeld)}).`)
      return
    }

    lockRef.current = true
    setSubmitting(true)
    setErrorMsg(null)
    try {
      await api.returnBooking(booking.id, {
        items: itemStates.map((r) => ({
          piece_id: r.piece_id,
          returned: r.returned,
          condition_on_return: r.condition_on_return.trim() || null,
          damage_note: r.damage_note.trim() || null,
          damage_charge: Math.max(0, Number(r.damage_charge || 0)),
        })),
        late_fee_override: lateFeeInput !== '' ? Math.max(0, Number(lateFeeInput)) : null,
        deposit_refund_amount: Number(parsedRefund.toFixed(2)),
        deposit_refund_method: refundMethod,
        send_to_cleaning: sendToCleaning,
      })
      const partialNote =
        selectedItems.length < openItems.length
          ? `${selectedItems.length} of ${openItems.length} items marked returned.`
          : 'Return recorded successfully.'
      toast.success(partialNote)
      await onUpdated(booking.id, 'return')
      onClose()
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to record rental return.')
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      lockRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="admin-list-item mt-3 pt-3 border-t border-tan/40 bg-cream/70 rounded-xl p-3.5 sm:p-4 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
          <RotateCcw className="w-4 h-4 text-brown" />
          Mark Returned {openItems.length > 1 ? `(${selectedItems.length}/${openItems.length} items)` : ''}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface cursor-pointer"
          aria-label="Close return form"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {previousReturned.length > 0 && (
        <div className="text-xs text-ink-muted bg-surface border border-beige rounded-lg px-3 py-2">
          Already returned: {previousReturned.map((it) => it.piece?.name || it.piece_name).join(', ')}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-beige/40 border border-brown/40 px-3 py-2 text-xs font-semibold text-ink"
        >
          <AlertCircle className="w-4 h-4 text-brown shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="space-y-2.5">
        {itemStates.map((it, idx) => (
          <div
            key={it.piece_id}
            className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
              it.returned ? 'bg-surface border-beige' : 'bg-beige/40 border-beige/60 opacity-75'
            }`}
          >
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={it.returned}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setItemStates((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, returned: checked } : row))
                    )
                  }}
                  className="w-4 h-4 accent-brown rounded cursor-pointer"
                />
                <span className="font-bold text-sm text-ink truncate">{it.name}</span>
                {it.sku && (
                  <span className="text-[11px] font-mono text-ink-muted shrink-0">({it.sku})</span>
                )}
              </div>
              <span className="text-[11px] font-semibold text-ink-muted shrink-0">
                {it.returned ? 'Returning now' : 'Keep with customer'}
              </span>
            </label>

            {it.returned && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Return Condition
                  </label>
                  <input
                    type="text"
                    value={it.condition_on_return}
                    onChange={(e) => {
                      const val = e.target.value
                      setItemStates((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, condition_on_return: val } : row
                        )
                      )
                    }}
                    placeholder="Clean / minor stain"
                    className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-beige bg-surface text-base lg:text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Damage Charge (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={it.damage_charge}
                    onChange={(e) => {
                      const val = e.target.value
                      setItemStates((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, damage_charge: val } : row))
                      )
                    }}
                    className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-beige bg-surface text-base lg:text-xs font-semibold text-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Damage Note
                  </label>
                  <input
                    type="text"
                    value={it.damage_note}
                    onChange={(e) => {
                      const val = e.target.value
                      setItemStates((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, damage_note: val } : row))
                      )
                    }}
                    placeholder="Optional detail"
                    className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-beige bg-surface text-base lg:text-xs text-ink"
                  />
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Late fee & Deposit Refund calculation */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">
            Late Fee (₹) {overdueDays > 0 ? `(${overdueDays}d overdue)` : ''}
          </label>
          <input
            type="number"
            min="0"
            step="50"
            value={lateFeeInput}
            onChange={(e) => setLateFeeInput(e.target.value)}
            className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm font-semibold text-ink"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1 text-xs">
            <label className="font-semibold text-ink">Deposit Refund (₹)</label>
            <span className="text-ink-muted">Held: {formatBillInr(depositHeld)}</span>
          </div>
          <input
            type="number"
            min="0"
            max={depositHeld}
            step="50"
            value={refundAmount}
            onChange={(e) => {
              setRefundEdited(true)
              setRefundAmount(e.target.value)
            }}
            className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm font-semibold text-ink"
          />
          {depositHeld > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-1">
              <button
                type="button"
                onClick={() => {
                  setRefundEdited(false)
                  setRefundAmount(String(suggestedRefund))
                }}
                className="px-2 py-0.5 rounded bg-surface border border-beige text-[11px] font-semibold text-ink hover:bg-beige/40 cursor-pointer"
              >
                Net ({formatBillInr(suggestedRefund)})
              </button>
              <button
                type="button"
                onClick={() => {
                  setRefundEdited(true)
                  setRefundAmount(String(depositHeld))
                }}
                className="px-2 py-0.5 rounded bg-surface border border-beige text-[11px] font-semibold text-ink hover:bg-beige/40 cursor-pointer"
              >
                Full ({formatBillInr(depositHeld)})
              </button>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink mb-1">Refund Mode</label>
          <select
            value={refundMethod}
            onChange={(e) => setRefundMethod(e.target.value)}
            className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
          >
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="card">Card</option>
            <option value="bank_transfer">Bank Transfer</option>
          </select>
        </div>
      </div>

      {/* Clear Deposit & Charges Settlement Preview */}
      <div className="rounded-xl bg-surface border border-beige px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
        <div className="space-x-3 text-ink-muted">
          <span>
            New charges (Late + Damage):{' '}
            <strong className="text-ink">{formatBillInr(incrementalDamage + lateFeeDelta)}</strong>
          </span>
          <span>
            Deposit kept after refund:{' '}
            <strong className="text-ink">
              {formatBillInr(Math.max(0, depositHeld - Math.max(0, parsedRefund)))}
            </strong>
          </span>
        </div>
        <label className="inline-flex items-center gap-2 font-semibold text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={sendToCleaning}
            onChange={(e) => setSendToCleaning(e.target.checked)}
            className="w-4 h-4 accent-brown rounded cursor-pointer"
          />
          Send returned piece(s) to In Cleaning
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-2 min-h-[40px] rounded-xl border border-beige bg-surface text-xs font-semibold text-ink hover:bg-beige/40 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting || selectedItems.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
          {selectedItems.length < openItems.length ? 'Return Selected Item(s)' : 'Complete Return'}
        </button>
      </div>
    </form>
  )
}

export function EditBookingDrawer({ booking, onUpdated, onClose }) {
  const toast = useToast()
  const isRental = booking.kind === 'rent' || booking.kind === 'mixed'
  const fin = booking.financials || {}
  const paidCharges = Number(fin.paid_in_charges || 0)
  const depositHeld = Number(fin.deposit_held || 0)

  const [rentDate, setRentDate] = useState(booking.rent_date || '')
  const [dueDate, setDueDate] = useState(booking.due_date || '')
  const [discount, setDiscount] = useState(String(Number(booking.discount || 0)))
  const [depositAmount, setDepositAmount] = useState(String(Number(booking.deposit_amount || 0)))
  const [notes, setNotes] = useState(booking.notes || '')
  const [editItems, setEditItems] = useState(() =>
    (booking.items || [])
      .filter((it) => it.status !== 'cancelled')
      .map((it) => ({
        piece_id: it.piece_id,
        name: it.piece?.name || 'Garment',
        sku: it.piece?.sku || '',
        status: it.status,
        item_kind: it.item_kind || 'rent',
        rent_price: String(Number(it.rent_price || 0)),
        available_for_rent: it.piece?.available_for_rent !== false,
        available_for_sale: it.piece?.available_for_sale !== false,
      }))
  )

  const [catalog, setCatalog] = useState([])
  const [pieceQuery, setPieceQuery] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)
  const lockRef = useRef(false)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api
        .getPaginatedPieces({
          page: 1,
          pageSize: 100,
          search: pieceQuery.trim(),
          status: 'ALL',
          signal: controller.signal,
        })
        .then((res) => {
          if (active) setCatalog(res.pieces || [])
        })
        .catch(() => {})
    }, pieceQuery.trim() ? 160 : 0)
    return () => {
      active = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [pieceQuery])

  const filteredAddPieces = useMemo(() => {
    const q = pieceQuery.trim().toLowerCase()
    if (!q) return []
    const existingIds = new Set(editItems.map((i) => i.piece_id))
    return catalog
      .filter(
        (p) =>
          !existingIds.has(p.id) &&
          p.operational_status === 'active' &&
          !p.is_sold_out &&
          ((p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q))
      )
      .slice(0, 6)
  }, [catalog, pieceQuery, editItems])

  const hasRentItems = editItems.some((i) => i.item_kind === 'rent')
  const subtotal = editItems.reduce((s, i) => s + Math.max(0, Number(i.rent_price || 0)), 0)
  const parsedDiscount = Math.max(0, Number(discount || 0))
  const parsedDeposit = hasRentItems ? Math.max(0, Number(depositAmount || 0)) : 0
  const damageTotal = Number(fin.damage_total || 0)
  const lateFee = Number(booking.late_fee_charged || 0)
  const netTotal = Math.max(0, subtotal - parsedDiscount + lateFee + damageTotal)

  const handleAddPiece = (piece) => {
    const canRent = piece.available_for_rent !== false
    const defaultKind = canRent ? 'rent' : 'sale'
    const defaultPrice =
      defaultKind === 'sale'
        ? Number(piece.sale_price ?? 0) - Number(piece.sale_discount ?? 0) ||
          Number(piece.sale_price ?? 0)
        : Number(piece.rent_price ?? 0)
    setEditItems((prev) => [
      ...prev,
      {
        piece_id: piece.id,
        name: piece.name,
        sku: piece.sku || '',
        status: booking.status === 'active' ? 'picked_up' : 'reserved',
        item_kind: defaultKind,
        rent_price: String(Math.max(0, defaultPrice)),
        available_for_rent: canRent,
        available_for_sale: piece.available_for_sale !== false,
      },
    ])
    setPieceQuery('')
    setErrorMsg(null)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (lockRef.current) return
    if (editItems.length === 0) {
      setErrorMsg('At least one item is required on the bill.')
      return
    }
    if (hasRentItems && (!rentDate || !dueDate || dueDate < rentDate)) {
      setErrorMsg('Return due date must be on or after pickup date.')
      return
    }
    if (parsedDiscount > subtotal) {
      setErrorMsg('Discount cannot exceed item subtotal.')
      return
    }
    if (netTotal + 0.001 < paidCharges) {
      setErrorMsg(`Bill total cannot be below paid charges (${formatBillInr(paidCharges)}).`)
      return
    }

    lockRef.current = true
    setSubmitting(true)
    setErrorMsg(null)
    try {
      const payload = {
        discount: Number(parsedDiscount.toFixed(2)),
        deposit_amount: Number(parsedDeposit.toFixed(2)),
        notes: notes.trim() || null,
        items: editItems.map((i) => ({
          piece_id: i.piece_id,
          kind: i.item_kind,
          rent_price: Math.max(0, Number(i.rent_price || 0)),
        })),
      }
      if (hasRentItems || isRental) {
        payload.rent_date = rentDate
        payload.due_date = dueDate
      }
      await api.updateBooking(booking.id, payload)
      toast.success(`Bill ${booking.booking_no} updated.`)
      await onUpdated(booking.id, 'edit')
      onClose()
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to update bill.')
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      lockRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="admin-list-item mt-3 pt-3 border-t border-beige bg-cream/70 rounded-xl p-3.5 sm:p-4 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
          <Pencil className="w-4 h-4 text-brown" />
          Edit Entry & Recheck Availability
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface cursor-pointer"
          aria-label="Close edit form"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-beige/40 border border-brown/40 px-3 py-2 text-xs font-semibold text-ink"
        >
          <AlertCircle className="w-4 h-4 text-brown shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {hasRentItems && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Pickup Date</label>
            <input
              type="date"
              value={rentDate}
              onChange={(e) => {
                setRentDate(e.target.value)
                setErrorMsg(null)
              }}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Return Due Date</label>
            <input
              type="date"
              min={rentDate || undefined}
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value)
                setErrorMsg(null)
              }}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
            />
          </div>
        </div>
      )}

      {/* Items Editor */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-ink">Items on Bill</div>
        {editItems.map((it, idx) => {
          const isReturned = it.status === 'returned'
          const canToggleKind = booking.status === 'reserved' && !isReturned
          return (
            <div
              key={it.piece_id}
              className="bg-surface border border-beige rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-semibold text-sm text-ink truncate">
                  {it.name} {it.sku ? `(${it.sku})` : ''}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  {canToggleKind ? (
                    <div className="inline-flex rounded-lg border border-beige overflow-hidden text-[11px] font-semibold">
                      <button
                        type="button"
                        disabled={!it.available_for_rent}
                        onClick={() =>
                          setEditItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, item_kind: 'rent' } : row))
                          )
                        }
                        className={`px-2 py-1 cursor-pointer disabled:opacity-40 ${
                          it.item_kind === 'rent' ? 'bg-brown text-white' : 'bg-cream text-ink'
                        }`}
                      >
                        Rent
                      </button>
                      <button
                        type="button"
                        disabled={!it.available_for_sale}
                        onClick={() =>
                          setEditItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, item_kind: 'sale' } : row))
                          )
                        }
                        className={`px-2 py-1 cursor-pointer disabled:opacity-40 ${
                          it.item_kind === 'sale' ? 'bg-brown text-white' : 'bg-cream text-ink'
                        }`}
                      >
                        Buy
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] font-semibold uppercase text-ink-muted">
                      {it.item_kind === 'sale' ? 'Buy' : 'Rent'} {isReturned ? '· Returned' : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <div className="w-28">
                  <input
                    type="number"
                    min="0"
                    step="50"
                    aria-label={`Price for ${it.name}`}
                    value={it.rent_price}
                    onChange={(e) => {
                      const val = e.target.value
                      setEditItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, rent_price: val } : row))
                      )
                    }}
                    className="w-full px-2.5 py-1.5 min-h-[38px] rounded-lg border border-beige bg-cream/60 text-sm font-semibold text-ink text-right"
                  />
                </div>
                {editItems.length > 1 && !isReturned && (
                  <button
                    type="button"
                    onClick={() => setEditItems((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${it.name}`}
                    className="p-2 rounded-lg border border-beige text-ink-muted hover:text-brown hover:bg-beige/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )
        })}

        {/* Quick add another garment */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={pieceQuery}
            onChange={(e) => setPieceQuery(e.target.value)}
            placeholder="Add another item by SKU or name..."
            className="w-full pl-8 pr-3 py-2 min-h-[38px] rounded-xl border border-beige bg-surface text-xs text-ink"
          />
          {filteredAddPieces.length > 0 && (
            <div className="mt-1 rounded-xl border border-beige bg-surface shadow-md divide-y divide-beige max-h-48 overflow-y-auto">
              {filteredAddPieces.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAddPiece(p)}
                  className="w-full px-3 py-2 text-left text-xs hover:bg-beige/40 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="font-semibold text-ink truncate">
                    {p.sku} · {p.name}
                  </span>
                  <span className="inline-flex items-center gap-1 text-brown font-bold shrink-0">
                    <Plus className="w-3 h-3" /> Add
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">Discount (₹)</label>
          <input
            type="number"
            min="0"
            step="50"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
            className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm font-semibold text-ink"
          />
        </div>
        {hasRentItems && (
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label className="font-semibold text-ink">Security Deposit (₹)</label>
              {depositHeld > 0 && (
                <span className="text-ink-muted">Held: {formatBillInr(depositHeld)}</span>
              )}
            </div>
            <input
              type="number"
              min={depositHeld}
              step="100"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm font-semibold text-ink"
            />
          </div>
        )}
        <div className={hasRentItems ? '' : 'sm:col-span-2'}>
          <label className="block text-xs font-semibold text-ink mb-1">Notes</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Alteration or fitting notes"
            className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-beige text-xs">
        <div className="space-x-3 text-ink-muted">
          <span>
            New Total: <strong className="text-ink">{formatBillInr(netTotal)}</strong>
          </span>
          <span>
            Paid: <strong className="text-ink">{formatBillInr(paidCharges)}</strong>
          </span>
          <span>
            Balance: <strong className="text-ink">{formatBillInr(Math.max(0, netTotal - paidCharges))}</strong>
          </span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 min-h-[40px] rounded-xl border border-beige bg-surface text-xs font-semibold text-ink hover:bg-beige/40 cursor-pointer"
          >
            Discard
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            Save Changes
          </button>
        </div>
      </div>
    </form>
  )
}

export function CancelActionDrawer({ booking, onUpdated, onClose }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)
  const lockRef = useRef(false)

  const handleConfirm = async (e) => {
    e.preventDefault()
    if (lockRef.current) return
    lockRef.current = true
    setSubmitting(true)
    setErrorMsg(null)
    try {
      await api.cancelBooking(booking.id, reason.trim() || null)
      toast.success(`Bill ${booking.booking_no} cancelled and garment availability restored.`)
      await onUpdated(booking.id, 'cancel')
      onClose()
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to cancel bill.')
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      lockRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleConfirm}
      className="admin-list-item mt-3 pt-3 border-t border-brown/30 bg-beige/40 rounded-xl p-3.5 sm:p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <AlertTriangle className="w-4 h-4 text-brown shrink-0" />
          Cancel Bill #{booking.booking_no}?
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-ink-muted hover:text-ink cursor-pointer"
          aria-label="Close cancel prompt"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <p className="text-xs text-ink-muted">
        The bill will stay in history as <strong>Cancelled</strong> and booked/sold pieces will immediately be freed back to stock.
      </p>
      {errorMsg && (
        <div role="alert" className="text-xs font-semibold text-ink bg-surface border border-brown/40 rounded-lg px-3 py-2">
          {errorMsg}
        </div>
      )}
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason for cancellation (e.g. Date postponed, customer request)"
        className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-beige bg-surface text-base lg:text-xs text-ink"
        autoFocus
      />
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-2 min-h-[40px] rounded-xl border border-beige bg-surface text-xs font-semibold text-ink hover:bg-cream cursor-pointer"
        >
          Keep Bill
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-brown hover:bg-brown text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
          Confirm Cancel
        </button>
      </div>
    </form>
  )
}
