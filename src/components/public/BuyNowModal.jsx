import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  X,
  Phone,
  MessageCircle,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  QrCode,
  ShieldCheck,
  Clock,
} from 'lucide-react'
import { publicApi, buildCallHref, buildWhatsAppHref } from '../../lib/publicApi'
import { formatErrorMessage } from '../../lib/httpClient'
import { SHOP_CONFIG, formatPhoneDisplay } from '../../config/shop'

function formatINR(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`
}

function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

export default function BuyNowModal({
  open,
  onClose,
  product,
  selectedSize,
  unitPrice,
  settings,
  onOrderSuccess,
}) {
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerAddress, setCustomerAddress] = useState('')
  const [customerNotes, setCustomerNotes] = useState('')
  const [upiReferenceId, setUpiReferenceId] = useState('')
  const [screenshotUrl, setScreenshotUrl] = useState('')
  const [screenshotPreview, setScreenshotPreview] = useState('')
  const [uploadingProof, setUploadingProof] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [submittedOrder, setSubmittedOrder] = useState(null)

  const idempotencyKeyRef = useRef('')
  const closeBtnRef = useRef(null)

  useEffect(() => {
    if (!open) return
    idempotencyKeyRef.current = generateIdempotencyKey()
    setError(null)
    setSubmittedOrder(null)
    setSubmitting(false)
    setUploadingProof(false)
    setUploadProgress(0)
    const raf = requestAnimationFrame(() => {
      closeBtnRef.current?.focus()
    })
    return () => cancelAnimationFrame(raf)
  }, [open, product?.id, selectedSize])

  useEffect(() => {
    if (!open) return
    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevBodyOverflow
      document.documentElement.style.overflow = prevHtmlOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, submitting, onClose])

  if (!open || !product) return null

  const qrUrl = settings?.payment_qr_url || ''
  const paymentInstructions =
    settings?.payment_instructions ||
    'Scan the QR code using any UPI app (GPay, PhonePe, Paytm), pay the exact amount, and enter your 12-digit UPI Transaction / Reference ID below.'
  const phone = settings?.phone || SHOP_CONFIG.phone || ''
  const phoneDisplay = formatPhoneDisplay(phone) || SHOP_CONFIG.phoneDisplay || phone
  const callHref = buildCallHref(phone)
  const waHref = buildWhatsAppHref(
    settings?.whatsapp_number || SHOP_CONFIG.whatsapp || phone,
    `Hello ${settings?.shop_name || SHOP_CONFIG.name}, I would like to buy "${product.name}" (Size: ${selectedSize || product.size || 'Standard'}).`
  )
  const thumbUrl = product.photos?.[0]?.thumbnail_url || product.photos?.[0]?.url || ''

  const handleProofFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) {
      setError('Please upload a JPG, PNG, or WebP screenshot.')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Payment screenshot must be under 10 MB.')
      return
    }

    setError(null)
    setUploadingProof(true)
    setUploadProgress(10)
    try {
      const uploaded = await publicApi.uploadPaymentScreenshot(file, {
        onProgress: (pct) => setUploadProgress(pct),
      })
      setScreenshotUrl(uploaded.url)
      setScreenshotPreview(uploaded.url)
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to upload payment screenshot.'))
    } finally {
      setUploadingProof(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || uploadingProof) return

    const cleanName = customerName.trim()
    const cleanPhone = customerPhone.replace(/\D/g, '')
    const cleanUpi = upiReferenceId.trim()

    if (cleanName.length < 2) {
      setError('Please enter your full name.')
      return
    }
    if (cleanPhone.length < 10) {
      setError('Please enter a valid 10-digit mobile number.')
      return
    }
    if (cleanUpi.length < 4) {
      setError('Please enter the UPI Transaction / Reference ID.')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      const order = await publicApi.createOnlineOrder({
        piece_id: product.id,
        selected_size: selectedSize,
        customer_name: cleanName,
        customer_phone: cleanPhone,
        customer_address: customerAddress.trim(),
        customer_notes: customerNotes.trim(),
        upi_reference_id: cleanUpi,
        payment_screenshot_url: screenshotUrl || null,
        idempotency_key: idempotencyKeyRef.current,
      })
      setSubmittedOrder(order)
      onOrderSuccess?.(order)
    } catch (err) {
      setError(formatErrorMessage(err, 'Unable to place your order. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  const modalContent = (
    <div
      className="fixed inset-0 z-50 bg-ink/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4 overflow-hidden overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="buy-now-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose()
      }}
    >
      <div className="bg-surface w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[88dvh] rounded-2xl border border-beige shadow-2xl flex flex-col overflow-hidden min-h-0">
        {/* Pinned Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-beige bg-cream flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-brown-mid">
              {settings?.shop_name || SHOP_CONFIG.name}
            </p>
            <h2
              id="buy-now-modal-title"
              className="font-sans text-lg sm:text-xl font-semibold text-ink truncate"
            >
              {submittedOrder ? 'Order Submitted' : 'Complete Your Purchase'}
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close checkout"
            className="shrink-0 w-10 h-10 rounded-full bg-surface border border-beige hover:bg-beige/40 text-ink flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Independently Scrollable Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 sm:space-y-5"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Product Summary */}
          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-beige/40 border border-beige">
            {thumbUrl && (
              <img
                src={thumbUrl}
                alt={product.name}
                className="w-16 h-20 rounded-lg object-cover border border-beige shrink-0"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-sans text-sm sm:text-base font-semibold text-ink truncate">{product.name}</p>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-surface border border-beige text-xs font-semibold text-ink">
                  Size: {selectedSize || product.size || 'Standard'}
                </span>
                {product.category && (
                  <span className="text-xs text-ink-muted">{product.category}</span>
                )}
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-xs font-medium text-ink-muted">
                Total Payable
              </p>
              <p className="font-sans text-lg font-bold text-brown">{formatINR(unitPrice)}</p>
            </div>
          </div>

          {submittedOrder ? (
            <div className="rounded-2xl border border-tan/40 bg-cream p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-beige/60 text-ink border border-tan flex items-center justify-center mx-auto">
                <Clock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-beige/60 text-ink border border-tan text-xs font-bold uppercase tracking-wider">
                  Pending Verification
                </span>
                <h3 className="font-sans text-xl sm:text-2xl font-bold text-ink pt-1">
                  Order #{submittedOrder.order_no} Received
                </h3>
                <p className="text-sm text-ink-muted max-w-md mx-auto">
                  Thank you, <span className="font-semibold text-ink">{submittedOrder.customer_name}</span>.
                  Our showroom team will verify your UPI reference ({submittedOrder.upi_reference_id})
                  and confirm your order on <span className="font-semibold text-ink">{submittedOrder.customer_phone}</span>.
                </p>
              </div>
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                {callHref && (
                  <a
                    href={callHref}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface hover:bg-beige/40 text-ink font-semibold text-sm"
                  >
                    <Phone className="w-4 h-4 text-brown" />
                    Call Showroom ({phoneDisplay})
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white font-semibold text-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Done
                </button>
              </div>
            </div>
          ) : !qrUrl ? (
            <div className="rounded-2xl border border-beige bg-cream p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-cream text-brown flex items-center justify-center mx-auto">
                <QrCode className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-sans text-lg sm:text-xl font-semibold text-ink">
                  Online Payment Is Currently Unavailable
                </h3>
                <p className="text-sm text-ink-muted max-w-md mx-auto">
                  Our online UPI QR payment is not active right now. Please call our showroom to
                  complete your purchase for <span className="font-semibold text-ink">{product.name}</span>.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                {callHref && (
                  <a
                    href={callHref}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] rounded-xl bg-brown hover:bg-brown-mid text-white font-semibold text-sm"
                  >
                    <Phone className="w-4 h-4" />
                    Call Showroom{phoneDisplay ? ` (${phoneDisplay})` : ''}
                  </a>
                )}
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl border border-brown text-brown bg-surface hover:bg-cream font-semibold text-sm"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Message on WhatsApp
                  </a>
                )}
              </div>
            </div>
          ) : (
            <form id="buy-now-checkout-form" onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-beige/40 border border-brown/40 text-ink text-sm font-medium flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-brown shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Step 1: QR & Instructions */}
              <div className="rounded-2xl border border-tan/40 bg-cream p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  <div className="bg-white p-3 rounded-xl border border-beige shadow-xs shrink-0">
                    <img
                      src={qrUrl}
                      alt={`${settings?.shop_name || SHOP_CONFIG.name} UPI Payment QR Code`}
                      className="w-44 h-44 sm:w-48 sm:h-48 object-contain"
                    />
                  </div>
                  <div className="space-y-2 text-center sm:text-left">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-beige text-ink border border-tan/50 text-[11px] font-bold uppercase tracking-wider">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Step 1 · Scan &amp; Pay {formatINR(unitPrice)}
                    </div>
                    <p className="text-sm text-ink leading-relaxed whitespace-pre-line">
                      {paymentInstructions}
                    </p>
                    {phoneDisplay && (
                      <p className="text-xs text-ink-muted">
                        Need help? Call showroom:{' '}
                        <a href={callHref} className="font-semibold text-brown underline">
                          {phoneDisplay}
                        </a>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Step 2: Customer & Payment Reference */}
              <div className="space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Step 2 · Customer &amp; Payment Details
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="buy-now-name"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      Full Name <span className="text-brown">*</span>
                    </label>
                    <input
                      id="buy-now-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-sm text-ink focus:outline-none focus:border-brown"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="buy-now-phone"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      Mobile Number <span className="text-brown">*</span>
                    </label>
                    <input
                      id="buy-now-phone"
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-sm text-ink focus:outline-none focus:border-brown"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="buy-now-upi"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    UPI Transaction / Reference ID <span className="text-brown">*</span>
                  </label>
                  <input
                    id="buy-now-upi"
                    type="text"
                    required
                    value={upiReferenceId}
                    onChange={(e) => setUpiReferenceId(e.target.value)}
                    placeholder="e.g. 432198765432 or UTR reference"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-sm text-ink font-mono focus:outline-none focus:border-brown"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="buy-now-address"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      Delivery / Pickup Address (Optional)
                    </label>
                    <input
                      id="buy-now-address"
                      type="text"
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder="City / full delivery address"
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-sm text-ink focus:outline-none focus:border-brown"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="buy-now-notes"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      Order Notes (Optional)
                    </label>
                    <input
                      id="buy-now-notes"
                      type="text"
                      value={customerNotes}
                      onChange={(e) => setCustomerNotes(e.target.value)}
                      placeholder="Alteration or delivery note"
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-sm text-ink focus:outline-none focus:border-brown"
                    />
                  </div>
                </div>

                {/* Optional Screenshot Upload */}
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Payment Screenshot (Optional)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-beige bg-beige/40 hover:bg-cream text-sm font-semibold text-ink cursor-pointer">
                      {uploadingProof ? (
                        <Loader2 className="w-4 h-4 animate-spin text-brown" />
                      ) : (
                        <Upload className="w-4 h-4 text-brown" />
                      )}
                      <span>
                        {uploadingProof
                          ? `Uploading (${uploadProgress}%)...`
                          : screenshotUrl
                            ? 'Replace Screenshot'
                            : 'Upload Screenshot'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleProofFileChange}
                        disabled={uploadingProof || submitting}
                        className="sr-only"
                      />
                    </label>
                    {screenshotPreview && (
                      <div className="flex items-center gap-2">
                        <img
                          src={screenshotPreview}
                          alt="Uploaded payment proof"
                          className="w-11 h-11 rounded-lg object-cover border border-beige"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setScreenshotUrl('')
                            setScreenshotPreview('')
                          }}
                          className="text-xs font-semibold text-brown hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

            </form>
          )}
        </div>

        {/* Pinned Footer for Checkout Submission */}
        {!submittedOrder && qrUrl && (
          <div className="shrink-0 px-4 sm:px-6 py-3.5 border-t border-beige bg-cream flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-xs text-ink-muted">
              Marked <strong className="text-ink">Pending Verification</strong> until our team confirms your payment.
            </p>
            <button
              type="submit"
              form="buy-now-checkout-form"
              disabled={submitting || uploadingProof}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] rounded-xl bg-brown hover:bg-brown-mid text-white font-semibold text-sm shadow-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Submitting Order...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Submit Order ({formatINR(unitPrice)})
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  )

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent
}
