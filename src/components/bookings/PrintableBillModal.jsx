import React, { useEffect, useRef, useState } from 'react'
import { X, Printer, Download, MessageCircle, Loader2, ExternalLink } from 'lucide-react'
import { SHOP_CONFIG, formatPhoneDisplay } from '../../config/shop'
import { api } from '../../lib/api'
import { formatErrorMessage } from '../../lib/httpClient'
import { useToast } from '../../lib/ToastContext'
import { buildBookingWhatsAppUrl, formatBillDate, formatBillInr } from '../../lib/billShare'
import BrandLogo from '../ui/BrandLogo'
import Modal from '../ui/Modal'
import { TransactionKindBadge } from './BookingStatusBadge'

export default function PrintableBillModal({ booking, siteSettings = null, onClose }) {
  const toast = useToast()
  const [invoice, setInvoice] = useState(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [pdfFallbackUrl, setPdfFallbackUrl] = useState(null)
  const pdfLockRef = useRef(false)
  const blobUrlRef = useRef(null)
  const lastBookingRef = useRef(booking)
  if (booking) {
    lastBookingRef.current = booking
  }
  const activeBooking = booking || lastBookingRef.current

  useEffect(() => {
    setPdfFallbackUrl(null)
    if (!booking?.id) {
      setInvoice(null)
      return undefined
    }
    let active = true
    const controller = new AbortController()
    api
      .getInvoiceByBookingId(booking.id, { signal: controller.signal })
      .then((inv) => {
        if (active) setInvoice(inv)
      })
      .catch(() => {})
    return () => {
      active = false
      controller.abort()
    }
  }, [booking?.id])

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current)
      }
    }
  }, [])

  if (!activeBooking && !booking) return null

  const items = Array.isArray(activeBooking.items) ? activeBooking.items : []
  const financials = activeBooking.financials || {}
  const isMixed = activeBooking.kind === 'mixed'
  const isRental = activeBooking.kind === 'rent' || isMixed
  const subtotal = items.reduce((s, it) => s + Number(it.rent_price || 0), 0)
  const discount = Number(activeBooking.discount || 0)
  const lateFee = Number(activeBooking.late_fee_charged ?? financials.late_fee ?? 0)
  const damageTotal = Number(financials.damage_total ?? 0)
  const chargesTotal = Number(
    financials.charges_total ?? Math.max(0, subtotal - discount + lateFee + damageTotal)
  )
  const paidCharges = Number(financials.paid_in_charges ?? 0)
  const balanceDue = Number(financials.balance_due ?? Math.max(0, chargesTotal - paidCharges))
  const depositExpected = Number(activeBooking.deposit_amount ?? financials.deposit_expected ?? 0)
  const depositHeld = Number(financials.deposit_held ?? 0)

  const waShareUrl = buildBookingWhatsAppUrl(activeBooking, siteSettings)
  const shopName = siteSettings?.shop_name || SHOP_CONFIG.name
  const shopTagline = siteSettings?.tagline || SHOP_CONFIG.tagline
  const shopPhone = formatPhoneDisplay(siteSettings?.phone || SHOP_CONFIG.phone)
  const shopAddress = siteSettings?.address || SHOP_CONFIG.address
  const shopInsta = siteSettings?.instagram || SHOP_CONFIG.instagram

  const handleDownloadPdf = async () => {
    if (pdfLockRef.current) return
    pdfLockRef.current = true
    setDownloadingPdf(true)
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current)
      blobUrlRef.current = null
      setPdfFallbackUrl(null)
    }
    try {
      let inv = invoice
      if (!inv?.invoice_number) {
        inv = await api.createInvoice({ booking_id: activeBooking.id })
        setInvoice(inv)
      }
      const { generateInvoicePdf } = await import('../../lib/generateInvoicePdf')
      const res = await generateInvoicePdf(activeBooking, inv, siteSettings)
      if (res?.blocked && res.blobUrl) {
        blobUrlRef.current = res.blobUrl
        setPdfFallbackUrl({
          url: res.blobUrl,
          filename: res.filename || `${inv.invoice_number}.pdf`,
        })
        toast.warning('Automatic download blocked. Use Save PDF below.')
      } else {
        toast.success(`Invoice ${inv.invoice_number} downloaded.`)
      }
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to generate PDF bill.'))
    } finally {
      pdfLockRef.current = false
      setDownloadingPdf(false)
    }
  }

  return (
    <Modal
      open={Boolean(booking)}
      onClose={onClose}
      ariaLabel={`Bill ${activeBooking.booking_no}`}
      maxWidthClass="max-w-2xl"
      panelClassName="bg-cream border-tan/50"
      backdropClassName="p-0 sm:p-6"
      zIndexClass="z-[95]"
    >
        {/* Top Action Bar */}
        <div className="no-print px-4 py-3 bg-surface border-b border-tan/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print Bill
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-tan bg-cream hover:bg-beige/40 text-ink text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {downloadingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              PDF
            </button>
            {waShareUrl && (
              <a
                href={waShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-brown hover:bg-brown-mid text-white text-xs sm:text-sm font-semibold"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bill preview"
            className="p-2 min-h-[40px] min-w-[40px] rounded-xl border border-tan/50 text-ink-muted hover:text-ink hover:bg-beige/40 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {pdfFallbackUrl && (
          <div className="no-print px-4 py-2.5 bg-beige border-b border-tan flex items-center justify-between gap-2 text-xs">
            <span className="text-ink font-medium">PDF ready to save:</span>
            <a
              href={pdfFallbackUrl.url}
              download={pdfFallbackUrl.filename}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-surface border border-tan text-ink font-bold"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Save {pdfFallbackUrl.filename}
            </a>
          </div>
        )}

        {/* Official Printable Sheet */}
        <article
          data-testid="find-entry-printable-bill"
          className="print-bill-sheet bg-surface m-3 sm:m-5 rounded-xl border border-beige shadow-xs overflow-hidden"
        >
          <div className="p-4 sm:p-6 border-b-2 border-brown bg-cream flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrandLogo variant="circle" size="circle" />
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold text-brown tracking-wide">
                  {shopName}
                </h2>
                <p className="text-xs font-medium text-brown-mid">{shopTagline}</p>
                <p className="text-[11px] text-ink-muted mt-0.5 break-words">
                  {[shopPhone, shopInsta].filter(Boolean).join(' · ')}
                </p>
                {shopAddress && <p className="text-[11px] text-ink-muted">{shopAddress}</p>}
              </div>
            </div>
            <div className="sm:text-right space-y-1 flex-shrink-0">
              <TransactionKindBadge kind={activeBooking.kind} />
              <div className="text-sm font-bold text-ink">Bill #{activeBooking.booking_no}</div>
              {invoice?.invoice_number && (
                <div className="text-xs font-semibold text-brown">
                  Invoice #{invoice.invoice_number}
                </div>
              )}
              <div className="text-xs text-ink-muted">
                Date: {formatBillDate(activeBooking.rent_date || activeBooking.created_at)}
              </div>
              {activeBooking.status === 'cancelled' && (
                <div className="inline-block px-2 py-0.5 rounded bg-cream border border-tan/40 text-[10px] font-bold uppercase text-ink">
                  Cancelled
                </div>
              )}
            </div>
          </div>

          <div className="p-4 sm:px-6 grid grid-cols-1 sm:grid-cols-2 gap-3 border-b border-beige bg-surface">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block">
                Billed To
              </span>
              <p className="font-bold text-ink text-base mt-0.5">{activeBooking.customer_name}</p>
              <p className="text-xs text-ink-muted">{activeBooking.customer_phone}</p>
              {activeBooking.customer_address && (
                <p className="text-xs text-ink-muted mt-0.5">{activeBooking.customer_address}</p>
              )}
            </div>
            {isRental && (
              <div className="sm:text-right">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block">
                  Rental Dates
                </span>
                <p className="text-xs sm:text-sm font-semibold text-ink mt-0.5">
                  Pickup: {formatBillDate(activeBooking.rent_date)}
                </p>
                <p className="text-xs sm:text-sm font-semibold text-brown">
                  Return Due: {formatBillDate(activeBooking.due_date)}
                </p>
              </div>
            )}
          </div>

          <div className="p-4 sm:px-6 space-y-4">
            <div className="divide-y divide-beige border-b border-beige pb-3">
              {items.map((it) => {
                const p = it.piece || {}
                const itemKind = it.item_kind === 'sale' ? 'sale' : 'rent'
                return (
                  <div
                    key={it.id || it.piece_id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">{p.name || 'Garment'}</div>
                      <div className="text-xs text-ink-muted flex flex-wrap items-center gap-1.5 mt-0.5">
                        {p.sku && <span className="font-mono">{p.sku}</span>}
                        {p.category && <span>· {p.category}</span>}
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            itemKind === 'sale'
                              ? 'bg-cream text-brown border-tan'
                              : 'bg-beige text-ink border-tan'
                          }`}
                        >
                          {itemKind === 'sale' ? 'Buy' : 'Rent'}
                        </span>
                        {itemKind === 'rent' && it.status === 'returned' && (
                          <span className="text-[10px] font-bold uppercase text-ink-muted">
                            (Returned)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right font-bold text-ink whitespace-nowrap">
                      {formatBillInr(it.rent_price)}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="bg-cream rounded-xl border border-beige p-4 space-y-1.5 text-sm">
              <div className="flex justify-between text-xs text-ink-muted">
                <span>Bill Subtotal</span>
                <span className="font-semibold text-ink">{formatBillInr(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-xs text-ink-muted">
                  <span>Discount</span>
                  <span className="font-semibold text-ink">- {formatBillInr(discount)}</span>
                </div>
              )}
              {lateFee > 0 && (
                <div className="flex justify-between text-xs text-ink-muted">
                  <span>Late Fee</span>
                  <span className="font-semibold text-ink">{formatBillInr(lateFee)}</span>
                </div>
              )}
              {damageTotal > 0 && (
                <div className="flex justify-between text-xs text-ink-muted">
                  <span>Damage Charge</span>
                  <span className="font-semibold text-ink">{formatBillInr(damageTotal)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-beige font-bold text-ink">
                <span>Bill Total (Charges)</span>
                <span className="text-brown">{formatBillInr(chargesTotal)}</span>
              </div>
              <div className="flex justify-between text-xs text-ink-muted">
                <span>Paid Towards Bill</span>
                <span className="font-semibold text-brown">{formatBillInr(paidCharges)}</span>
              </div>
              <div className="flex justify-between text-xs text-ink-muted">
                <span>Balance Due</span>
                <span className="font-bold text-ink">{formatBillInr(balanceDue)}</span>
              </div>

              {isRental && (depositExpected > 0 || depositHeld > 0) && (
                <div className="mt-2 pt-2 border-t border-dashed border-tan/60 space-y-1">
                  <div className="flex justify-between text-xs font-bold text-ink">
                    <span>Security Deposit (Refundable · Separate)</span>
                    <span className="text-brown-mid">{formatBillInr(depositExpected)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-ink-muted">
                    <span>Deposit Held</span>
                    <span>{formatBillInr(depositHeld)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </article>
    </Modal>
  )
}
