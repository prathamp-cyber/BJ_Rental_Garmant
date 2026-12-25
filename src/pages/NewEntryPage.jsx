import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Search,
  UserCheck,
  UserPlus,
  Phone,
  Plus,
  Trash2,
  Calendar,
  IndianRupee,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Printer,
  Download,
  MessageCircle,
  Sparkles,
  Loader2,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react'
import { api, photoUrl } from '../lib/api'
import { addDaysLocalIST, formatDateIST, todayLocalIST } from '../lib/dates'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import { SHOP_CONFIG, formatPhoneDisplay } from '../config/shop'
import { buildBookingWhatsAppUrl } from '../lib/billShare'
import AnimatedTick from '../components/ui/AnimatedTick'
import BrandLogo from '../components/ui/BrandLogo'
import GarmentPlaceholder from '../components/inventory/GarmentPlaceholder'
import { TransactionKindBadge } from '../components/bookings/BookingStatusBadge'

const PAYMENT_MODES = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank' },
]

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

function getIstTodayIso() {
  return todayLocalIST()
}

function addDaysIso(isoDate, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate || '')) return todayLocalIST()
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + Number(days || 0)))
  const yyyy = dt.getUTCFullYear()
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(dt.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function extractPhoneDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12)
  }
  if (digits.length > 10 && digits.startsWith('0')) {
    return digits.slice(1, 11)
  }
  return digits.slice(0, 10)
}

function formatInr(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function formatHumanDate(raw) {
  return formatDateIST(raw, '-')
}

function getPieceDefaultBuyPrice(piece) {
  const sale = Number(piece?.sale_price ?? 0)
  const disc = Number(piece?.sale_discount ?? 0)
  if (!(sale > 0)) return 0
  const net = Math.max(0, sale - disc)
  return net > 0 ? net : sale
}

function getPieceDefaultRentPrice(piece) {
  return Number(piece?.rent_price ?? 0) > 0 ? Number(piece.rent_price) : 0
}

export default function NewEntryPage() {
  const toast = useToast()

  // Stable idempotency key for the active bill draft
  const idempotencyKeyRef = useRef(createIdempotencyKey())
  const submitLockRef = useRef(false)
  const phoneInputRef = useRef(null)
  const nameInputRef = useRef(null)
  const itemSearchInputRef = useRef(null)
  const dueManuallyEditedRef = useRef(false)
  const depositManuallyEditedRef = useRef(false)

  // Settings & showroom metadata
  const [defaultRentalDays, setDefaultRentalDays] = useState(3)
  const [siteSettings, setSiteSettings] = useState(null)

  // Customer state
  const [phoneInput, setPhoneInput] = useState('')
  const [customerId, setCustomerId] = useState(null)
  const [matchedCustomer, setMatchedCustomer] = useState(null)
  const [lookingUpPhone, setLookingUpPhone] = useState(false)
  const [customerSuggestions, setCustomerSuggestions] = useState([])
  const [customerName, setCustomerName] = useState('')
  const [customerAddress, setCustomerAddress] = useState('')
  const [showAddressField, setShowAddressField] = useState(false)

  // Dates state (used whenever >= 1 Rent item exists)
  const todayIst = useMemo(() => getIstTodayIso(), [])
  const [rentDate, setRentDate] = useState(() => getIstTodayIso())
  const [dueDate, setDueDate] = useState(() => addDaysIso(getIstTodayIso(), 3))

  // Item search & catalog cache state
  const [itemQuery, setItemQuery] = useState('')
  const [catalogPieces, setCatalogPieces] = useState([])
  const [searchResults, setSearchResults] = useState([])
  const [searchingPieces, setSearchingPieces] = useState(false)
  const [catalogError, setCatalogError] = useState(null)
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false)
  const [highlightedIdx, setHighlightedIdx] = useState(0)

  // Cart items
  const [billItems, setBillItems] = useState([])

  // Payment & deposit state
  const [discountInput, setDiscountInput] = useState('')
  const [advanceInput, setAdvanceInput] = useState('')
  const [depositInput, setDepositInput] = useState('0')
  const [depositCollectedNow, setDepositCollectedNow] = useState(true)
  const [paymentMethod, setPaymentMethod] = useState('upi')
  const [notesInput, setNotesInput] = useState('')
  const [showNotesField, setShowNotesField] = useState(false)

  // Submission & saved receipt state
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [savedBooking, setSavedBooking] = useState(null)
  const [savedInvoice, setSavedInvoice] = useState(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [pdfFallbackUrl, setPdfFallbackUrl] = useState(null)

  const phoneDigits = useMemo(() => extractPhoneDigits(phoneInput), [phoneInput])
  const hasRentItems = useMemo(() => billItems.some((it) => it.mode === 'rent'), [billItems])
  const hasSaleItems = useMemo(() => billItems.some((it) => it.mode === 'sale'), [billItems])

  // Focus phone box on fresh entry (only if another field isn't already focused)
  useEffect(() => {
    if (!savedBooking) {
      const id = window.requestAnimationFrame(() => {
        const activeTag = document.activeElement?.tagName
        if (!activeTag || activeTag === 'BODY' || activeTag === 'MAIN') {
          phoneInputRef.current?.focus()
        }
      })
      return () => window.cancelAnimationFrame(id)
    }
    return undefined
  }, [savedBooking])

  // Cleanup any fallback blob URL
  useEffect(() => {
    return () => {
      if (pdfFallbackUrl?.url) {
        URL.revokeObjectURL(pdfFallbackUrl.url)
      }
    }
  }, [pdfFallbackUrl])

  // Load shop defaults & showroom branding settings once
  useEffect(() => {
    const controller = new AbortController()
    api
      .getShopSettings({ signal: controller.signal })
      .then((settings) => {
        if (!settings || controller.signal.aborted) return
        const days = Math.max(1, Number(settings.default_rental_days || 3))
        setDefaultRentalDays(days)
        if (!dueManuallyEditedRef.current) {
          setDueDate(addDaysLocalIST(days))
        }
      })
      .catch(() => {})

    api
      .getSiteSettings({ signal: controller.signal })
      .then((site) => {
        if (site && !controller.signal.aborted) {
          setSiteSettings(site)
        }
      })
      .catch(() => {})

    return () => controller.abort()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep deposit collection default sensible when pickup date toggles between today & future
  useEffect(() => {
    setDepositCollectedNow(rentDate <= todayIst)
  }, [rentDate, todayIst])

  // Load piece catalog with overlap check for current [rentDate, dueDate]
  const refreshPiecesCatalog = useCallback(async (fromDate, toDate, signal) => {
    setCatalogError(null)
    try {
      const res = await api.getPaginatedPieces({
        page: 1,
        pageSize: 100,
        from: fromDate,
        to: toDate,
        signal,
      })
      if (signal?.aborted) return
      const freshPieces = res.pieces || []
      setCatalogPieces(freshPieces)

      // Refresh metadata & overlap clashes on any items already in the bill
      const freshById = new Map(freshPieces.map((p) => [p.id, p]))
      setBillItems((prev) =>
        prev.map((line) => {
          const updated = freshById.get(line.piece.id)
          return updated ? { ...line, piece: updated } : line
        })
      )
    } catch (err) {
      if (!isAbortError(err)) {
        setCatalogError(formatErrorMessage(err, 'Unable to load garment catalog.'))
      }
    }
  }, [])

  useFocusAndSyncRefresh(
    () => {
      const validDates = rentDate && dueDate && dueDate >= rentDate
      refreshPiecesCatalog(
        validDates ? rentDate : undefined,
        validDates ? dueDate : undefined
      )
      api.getSiteSettings().then((site) => site && setSiteSettings(site)).catch(() => {})
    },
    { pause: Boolean(savedBooking) || isSubmitting }
  )

  useEffect(() => {
    if (savedBooking) return undefined
    const controller = new AbortController()
    const validDates = rentDate && dueDate && dueDate >= rentDate
    refreshPiecesCatalog(
      validDates ? rentDate : undefined,
      validDates ? dueDate : undefined,
      controller.signal
    )
    return () => controller.abort()
  }, [rentDate, dueDate, savedBooking, refreshPiecesCatalog])

  // Customer auto-lookup on phone entry (exact match when 10 digits, suggestions on partial)
  useEffect(() => {
    if (savedBooking) return undefined
    const controller = new AbortController()

    if (phoneDigits.length === 10) {
      setLookingUpPhone(true)
      api
        .lookupCustomerByPhone(phoneDigits, { signal: controller.signal })
        .then((found) => {
          if (controller.signal.aborted) return
          if (found) {
            setMatchedCustomer(found)
            setCustomerId(found.id)
            setCustomerName(found.full_name || '')
            setCustomerAddress(found.address || '')
            setCustomerSuggestions([])
          } else {
            setMatchedCustomer(null)
            setCustomerId(null)
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) {
            setLookingUpPhone(false)
          }
        })
      return () => controller.abort()
    }

    setMatchedCustomer(null)
    setCustomerId(null)

    const cleanedQuery = phoneInput.trim()
    if (cleanedQuery.length < 3) {
      setCustomerSuggestions([])
      return undefined
    }

    const timer = window.setTimeout(() => {
      api
        .getCustomers({ search: cleanedQuery, pageSize: 5, signal: controller.signal })
        .then((list) => {
          if (!controller.signal.aborted) {
            setCustomerSuggestions(list || [])
          }
        })
        .catch(() => {})
    }, 180)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [phoneDigits, phoneInput, savedBooking])

  // Live garment search by SKU code or name
  useEffect(() => {
    if (savedBooking) return undefined
    const q = itemQuery.trim()
    const qLower = q.toLowerCase()

    // Instant client-side filter from cached catalog first
    const localMatches = q
      ? catalogPieces.filter(
          (p) =>
            (p.sku && p.sku.toLowerCase().includes(qLower)) ||
            (p.name && p.name.toLowerCase().includes(qLower))
        )
      : catalogPieces.slice(0, 12)

    localMatches.sort((a, b) => {
      const aExactSku = a.sku?.toLowerCase() === qLower ? 1 : 0
      const bExactSku = b.sku?.toLowerCase() === qLower ? 1 : 0
      if (aExactSku !== bExactSku) return bExactSku - aExactSku
      const aStarts = a.sku?.toLowerCase().startsWith(qLower) ? 1 : 0
      const bStarts = b.sku?.toLowerCase().startsWith(qLower) ? 1 : 0
      return bStarts - aStarts
    })
    setSearchResults(localMatches.slice(0, 15))
    setHighlightedIdx(0)

    if (!q) {
      setSearchingPieces(false)
      return undefined
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setSearchingPieces(true)
      try {
        const validDates = rentDate && dueDate && dueDate >= rentDate
        const res = await api.getPaginatedPieces({
          page: 1,
          pageSize: 20,
          search: q,
          from: validDates ? rentDate : undefined,
          to: validDates ? dueDate : undefined,
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        const remote = res.pieces || []
        remote.sort((a, b) => {
          const aExactSku = a.sku?.toLowerCase() === qLower ? 1 : 0
          const bExactSku = b.sku?.toLowerCase() === qLower ? 1 : 0
          return bExactSku - aExactSku
        })
        setSearchResults(remote)
        setHighlightedIdx(0)
      } catch (err) {
        if (!isAbortError(err)) {
          // Keep localMatches cleanly if transient search error occurs
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchingPieces(false)
        }
      }
    }, 140)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [itemQuery, catalogPieces, rentDate, dueDate, savedBooking])

  // Keep default security deposit synced when rent items change (unless manually overridden)
  useEffect(() => {
    if (depositManuallyEditedRef.current) return
    const totalDefaultDeposit = billItems
      .filter((it) => it.mode === 'rent')
      .reduce((sum, it) => sum + Number(it.piece?.default_deposit || 0), 0)
    setDepositInput(String(totalDefaultDeposit))
  }, [billItems])

  const getDefaultModeForPiece = useCallback((piece) => {
    const canRent = piece.available_for_rent !== false && getPieceDefaultRentPrice(piece) > 0
    const canSale = piece.available_for_sale !== false && getPieceDefaultBuyPrice(piece) > 0
    if (canRent) return 'rent'
    if (canSale) return 'sale'
    return piece.available_for_rent !== false ? 'rent' : 'sale'
  }, [])

  const getPieceBlockReason = useCallback((piece) => {
    if (piece.archived_at) return 'Archived'
    const stock = Number(piece.stock_quantity ?? (piece.is_sold_out ? 0 : 1))
    if (piece.is_sold_out || stock <= 0) return 'Sold out'
    if (piece.operational_status && piece.operational_status !== 'active') {
      return piece.operational_status === 'in_cleaning' ? 'In Cleaning' : 'Maintenance'
    }
    return null
  }, [])

  const getLineConflict = useCallback((line) => {
    const piece = line.piece || {}
    const stock = Math.max(0, Number(piece.stock_quantity ?? (piece.is_sold_out ? 0 : 1)))
    if (piece.is_sold_out || stock <= 0) {
      return 'Sold out (no units available)'
    }
    if (line.mode === 'rent') {
      const overlaps = Array.isArray(piece.overlapping_bookings)
        ? piece.overlapping_bookings
        : []
      if (overlaps.length >= stock && overlaps[0]) {
        const c = overlaps[0]
        return `Already booked from ${c.rent_date} to ${c.due_date} (${c.booking_no})`
      }
    } else if (line.mode === 'sale') {
      const activeCount = Number(piece.active_booking_count || 0)
      if (activeCount >= stock) {
        const refs = Array.isArray(piece.active_booking_refs) && piece.active_booking_refs.length > 0
          ? ` (${piece.active_booking_refs.join(', ')})`
          : ''
        return `Has open rental booking${refs} — cannot sell`
      }
    }
    return null
  }, [])

  const addPieceToBill = useCallback(
    (piece) => {
      if (!piece) return
      const blockReason = getPieceBlockReason(piece)
      if (blockReason) {
        toast.warning(`"${piece.name}" cannot be added (${blockReason}).`)
        return
      }
      if (billItems.some((it) => it.piece.id === piece.id)) {
        toast.info(`"${piece.name}" is already in this bill.`)
        setItemQuery('')
        setSearchDropdownOpen(false)
        return
      }

      const mode = getDefaultModeForPiece(piece)
      const initialPrice =
        mode === 'sale' ? getPieceDefaultBuyPrice(piece) : getPieceDefaultRentPrice(piece)

      setBillItems((prev) => [
        ...prev,
        {
          piece,
          mode,
          price: initialPrice > 0 ? String(initialPrice) : '',
        },
      ])
      setItemQuery('')
      setSearchDropdownOpen(false)
      setSubmitError(null)
      itemSearchInputRef.current?.focus({ preventScroll: true })
    },
    [billItems, getDefaultModeForPiece, getPieceBlockReason, toast]
  )

  const handleToggleItemMode = (pieceId, nextMode) => {
    setBillItems((prev) =>
      prev.map((it) => {
        if (it.piece.id !== pieceId || it.mode === nextMode) return it
        const suggested =
          nextMode === 'sale'
            ? getPieceDefaultBuyPrice(it.piece)
            : getPieceDefaultRentPrice(it.piece)
        return {
          ...it,
          mode: nextMode,
          price: suggested > 0 ? String(suggested) : it.price,
        }
      })
    )
    setSubmitError(null)
  }

  const handleUpdateItemPrice = (pieceId, value) => {
    setBillItems((prev) =>
      prev.map((it) => (it.piece.id === pieceId ? { ...it, price: value } : it))
    )
    setSubmitError(null)
  }

  const handleRemoveItem = (pieceId) => {
    setBillItems((prev) => prev.filter((it) => it.piece.id !== pieceId))
    setSubmitError(null)
  }

  const handleRentDateChange = (nextRent) => {
    setRentDate(nextRent)
    if (!dueManuallyEditedRef.current || (dueDate && nextRent && dueDate < nextRent)) {
      setDueDate(addDaysIso(nextRent, defaultRentalDays))
    }
    setSubmitError(null)
  }

  const handlePickSuggestedCustomer = (cust) => {
    setPhoneInput(cust.phone || '')
    setMatchedCustomer(cust)
    setCustomerId(cust.id)
    setCustomerName(cust.full_name || '')
    setCustomerAddress(cust.address || '')
    setCustomerSuggestions([])
    itemSearchInputRef.current?.focus({ preventScroll: true })
  }

  // Live financial calculations (strictly separating refundable deposit from sale/rent charges)
  const financials = useMemo(() => {
    let rentSubtotal = 0
    let saleSubtotal = 0
    for (const it of billItems) {
      const price = Math.max(0, Number(it.price || 0))
      if (it.mode === 'sale') saleSubtotal += price
      else rentSubtotal += price
    }
    const subtotal = Number((rentSubtotal + saleSubtotal).toFixed(2))
    const discount = Math.max(0, Number(discountInput || 0))
    const netBill = Number(Math.max(0, subtotal - discount).toFixed(2))
    const advancePaid = Math.max(0, Number(advanceInput || 0))
    const balanceDue = Number(Math.max(0, netBill - advancePaid).toFixed(2))
    const depositAmount = hasRentItems ? Math.max(0, Number(depositInput || 0)) : 0
    const depositNow = hasRentItems && depositCollectedNow ? depositAmount : 0
    const collectNowTotal = Number((advancePaid + depositNow).toFixed(2))

    return {
      rentSubtotal: Number(rentSubtotal.toFixed(2)),
      saleSubtotal: Number(saleSubtotal.toFixed(2)),
      subtotal,
      discount,
      netBill,
      advancePaid,
      balanceDue,
      depositAmount,
      depositNow,
      collectNowTotal,
    }
  }, [billItems, discountInput, advanceInput, depositInput, depositCollectedNow, hasRentItems])

  const handleItemSearchKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSearchDropdownOpen(true)
      setHighlightedIdx((prev) =>
        searchResults.length > 0 ? (prev + 1) % searchResults.length : 0
      )
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSearchDropdownOpen(true)
      setHighlightedIdx((prev) =>
        searchResults.length > 0 ? (prev - 1 + searchResults.length) % searchResults.length : 0
      )
      return
    }
    if (e.key === 'Escape') {
      setSearchDropdownOpen(false)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (searchResults.length === 0) return
      const candidate = searchResults[highlightedIdx] || searchResults[0]
      if (candidate) {
        addPieceToBill(candidate)
      }
    }
  }

  const validateAndSubmit = async (e) => {
    if (e) e.preventDefault()
    if (submitLockRef.current || isSubmitting) return

    setSubmitError(null)

    if (phoneDigits.length !== 10) {
      setSubmitError('Enter a valid 10-digit customer mobile number.')
      phoneInputRef.current?.focus()
      return
    }
    if (!customerName.trim()) {
      setSubmitError('Customer name is required.')
      nameInputRef.current?.focus()
      return
    }
    if (billItems.length === 0) {
      setSubmitError('Add at least one garment item to create a bill.')
      itemSearchInputRef.current?.focus()
      return
    }

    for (const line of billItems) {
      const priceVal = Number(line.price)
      if (!Number.isFinite(priceVal) || priceVal <= 0) {
        setSubmitError(`Enter a valid price greater than ₹0 for "${line.piece.name}".`)
        return
      }
    }

    if (hasRentItems) {
      if (!rentDate || !dueDate) {
        setSubmitError('Pickup date and return date are required for rental items.')
        return
      }
      if (dueDate < rentDate) {
        setSubmitError('Return date cannot be before pickup date.')
        return
      }
    }

    if (financials.discount > financials.subtotal) {
      setSubmitError('Discount cannot exceed the item subtotal.')
      return
    }
    if (financials.advancePaid > financials.netBill) {
      setSubmitError('Advance payment cannot exceed net bill amount after discount.')
      return
    }

    const derivedKind =
      hasRentItems && hasSaleItems ? 'mixed' : hasRentItems ? 'rent' : 'sale'

    const payments = []
    if (financials.advancePaid > 0) {
      payments.push({
        direction: 'in',
        purpose: hasRentItems ? 'rent' : 'other',
        amount: financials.advancePaid,
        method: paymentMethod,
        note: hasRentItems && !hasSaleItems
          ? 'Advance toward rental bill'
          : derivedKind === 'mixed'
            ? 'Payment toward sale & rental charges'
            : 'Payment received at sale',
      })
    }

    if (hasRentItems && financials.depositNow > 0) {
      payments.push({
        direction: 'in',
        purpose: 'deposit',
        amount: financials.depositNow,
        method: paymentMethod,
        note: 'Refundable security deposit',
      })
    }

    const shouldReuseCustomerId =
      customerId &&
      matchedCustomer &&
      customerName.trim() === (matchedCustomer.full_name || '').trim() &&
      customerAddress.trim() === (matchedCustomer.address || '').trim()

    const payload = {
      kind: derivedKind,
      idempotency_key: idempotencyKeyRef.current,
      items: billItems.map((line) => ({
        piece_id: line.piece.id,
        kind: line.mode,
        price: Number(Number(line.price).toFixed(2)),
      })),
      ...(shouldReuseCustomerId
        ? { customer_id: customerId }
        : {
            customer_name: customerName.trim(),
            customer_phone: phoneDigits,
            customer_address: customerAddress.trim() || null,
          }),
      rent_date: hasRentItems ? rentDate : todayIst,
      due_date: hasRentItems ? dueDate : todayIst,
      discount: financials.discount,
      deposit_enabled: hasRentItems && financials.depositAmount > 0,
      deposit_amount: hasRentItems ? financials.depositAmount : 0,
      notes: notesInput.trim() || null,
      payments,
    }

    submitLockRef.current = true
    setIsSubmitting(true)

    try {
      const created = await api.createBooking(payload)
      setSavedBooking(created)
      setSavedInvoice(null)
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to save bill. Please check details and try again.')
      setSubmitError(msg)
      // Refresh live conflicts in case another counter booked the piece concurrently
      const validDates = rentDate && dueDate && dueDate >= rentDate
      refreshPiecesCatalog(validDates ? rentDate : undefined, validDates ? dueDate : undefined)
    } finally {
      submitLockRef.current = false
      setIsSubmitting(false)
    }
  }

  const handleResetNewEntry = () => {
    idempotencyKeyRef.current = createIdempotencyKey()
    submitLockRef.current = false
    dueManuallyEditedRef.current = false
    depositManuallyEditedRef.current = false

    if (pdfFallbackUrl?.url) {
      URL.revokeObjectURL(pdfFallbackUrl.url)
      setPdfFallbackUrl(null)
    }

    const freshToday = getIstTodayIso()
    setPhoneInput('')
    setCustomerId(null)
    setMatchedCustomer(null)
    setCustomerSuggestions([])
    setCustomerName('')
    setCustomerAddress('')
    setShowAddressField(false)
    setRentDate(freshToday)
    setDueDate(addDaysIso(freshToday, defaultRentalDays))
    setItemQuery('')
    setBillItems([])
    setDiscountInput('')
    setAdvanceInput('')
    setDepositInput('0')
    setDepositCollectedNow(true)
    setPaymentMethod('upi')
    setNotesInput('')
    setShowNotesField(false)
    setSubmitError(null)
    setSavedBooking(null)
    setSavedInvoice(null)
  }

  const handleDownloadPdf = async () => {
    if (!savedBooking || downloadingPdf) return
    setDownloadingPdf(true)
    if (pdfFallbackUrl?.url) {
      URL.revokeObjectURL(pdfFallbackUrl.url)
      setPdfFallbackUrl(null)
    }
    try {
      let inv = savedInvoice
      if (!inv?.invoice_number) {
        inv = await api.createInvoice({ booking_id: savedBooking.id })
        setSavedInvoice(inv)
      }
      const { generateInvoicePdf } = await import('../lib/generateInvoicePdf')
      const res = await generateInvoicePdf(savedBooking, inv, siteSettings)
      if (res?.blocked && res.blobUrl) {
        setPdfFallbackUrl({ url: res.blobUrl, filename: res.filename || `${inv.invoice_number}.pdf` })
        toast.warning('Automatic download blocked. Click Save PDF below.')
      } else {
        toast.success(`Invoice ${inv.invoice_number} ready.`)
      }
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to generate PDF invoice.'))
    } finally {
      setDownloadingPdf(false)
    }
  }

  // Saved Receipt & Printable Bill View
  if (savedBooking) {
    const receiptItems = Array.isArray(savedBooking.items) ? savedBooking.items : []
    const receiptFin = savedBooking.financials || {}
    const isMixed = savedBooking.kind === 'mixed'
    const isRental = savedBooking.kind === 'rent' || isMixed
    const subtotal = receiptItems.reduce((s, it) => s + Number(it.rent_price || 0), 0)
    const discount = Number(savedBooking.discount || 0)
    const chargesTotal = Number(receiptFin.charges_total ?? Math.max(0, subtotal - discount))
    const paidCharges = Number(receiptFin.paid_in_charges ?? 0)
    const balanceDue = Number(receiptFin.balance_due ?? Math.max(0, chargesTotal - paidCharges))
    const depositExpected = Number(
      savedBooking.deposit_amount ?? receiptFin.deposit_expected ?? 0
    )
    const depositHeld = Number(receiptFin.deposit_held ?? 0)
    const waShareUrl = buildBookingWhatsAppUrl(savedBooking, siteSettings)
    const shopName = siteSettings?.shop_name || SHOP_CONFIG.name
    const shopTagline = siteSettings?.tagline || SHOP_CONFIG.tagline
    const shopPhone = formatPhoneDisplay(siteSettings?.phone || SHOP_CONFIG.phone)
    const shopAddress = siteSettings?.address || SHOP_CONFIG.address
    const shopInsta = siteSettings?.instagram || SHOP_CONFIG.instagram

    return (
      <div className="max-w-3xl mx-auto space-y-5 admin-page-enter">
        {/* Saved Confirmation + Action Toolbar (hidden when printing) */}
        <div className="no-print bg-cream border border-tan rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3">
            <AnimatedTick size={28} className="mt-0.5" />
            <div>
              <h1 className="font-display text-xl font-bold text-ink">
                Bill Saved · {savedBooking.booking_no}
              </h1>
              <p className="text-xs sm:text-sm text-brown mt-0.5">
                {savedBooking.customer_name} ({savedBooking.customer_phone}) ·{' '}
                {receiptItems.length} {receiptItems.length === 1 ? 'item' : 'items'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetNewEntry}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown hover:bg-brown-mid text-white font-semibold text-sm rounded-xl shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Entry
          </button>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-surface hover:bg-beige/40 border border-beige text-ink font-semibold text-sm rounded-xl shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4 text-brown" />
            Print Bill
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-surface hover:bg-beige/40 border border-beige text-ink font-semibold text-sm rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
          >
            {downloadingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin text-brown" />
            ) : (
              <Download className="w-4 h-4 text-brown" />
            )}
            {savedInvoice?.invoice_number
              ? `Download PDF (${savedInvoice.invoice_number})`
              : 'Download PDF'}
          </button>

          {waShareUrl && (
            <a
              href={waShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-brown hover:bg-brown-mid text-white font-semibold text-sm rounded-xl shadow-xs"
            >
              <MessageCircle className="w-4 h-4" />
              Share on WhatsApp
            </a>
          )}

          <Link
            to={`/admin/bookings/${savedBooking.id}`}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-beige hover:bg-tan/25 border border-tan/50 text-ink font-semibold text-sm rounded-xl"
          >
            View / Manage Booking
          </Link>
        </div>

        {pdfFallbackUrl && (
          <div className="no-print bg-beige/60 border border-tan rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-ink font-medium">PDF ready to save:</span>
            <a
              href={pdfFallbackUrl.url}
              download={pdfFallbackUrl.filename}
              className="px-3 py-1.5 rounded-lg bg-beige/60 text-ink font-bold"
            >
              Save {pdfFallbackUrl.filename}
            </a>
          </div>
        )}

        {/* Official Printable Bill */}
        <article
          data-testid="printable-bill"
          className="print-bill-sheet bg-surface rounded-xl border border-beige shadow-sm overflow-hidden"
        >
          {/* Bill Brand Header */}
          <div className="p-5 sm:p-7 border-b-2 border-brown bg-cream/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <BrandLogo variant="circle" size="circle" />
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-brown tracking-wide">
                  {shopName}
                </h2>
                <p className="text-xs font-medium text-brown-mid">{shopTagline}</p>
                <p className="text-[11px] text-ink-muted mt-1">
                  {[shopPhone, shopInsta].filter(Boolean).join(' · ')}
                </p>
                {shopAddress && (
                  <p className="text-[11px] text-ink-muted">{shopAddress}</p>
                )}
              </div>
            </div>

            <div className="sm:text-right space-y-1">
              <TransactionKindBadge kind={savedBooking.kind} />
              <div className="text-sm font-bold text-ink">Bill #{savedBooking.booking_no}</div>
              {savedInvoice?.invoice_number && (
                <div className="text-xs font-semibold text-brown">
                  Invoice #{savedInvoice.invoice_number}
                </div>
              )}
              <div className="text-xs text-ink-muted">
                Date: {formatHumanDate(savedBooking.rent_date || savedBooking.created_at)}
              </div>
            </div>
          </div>

          {/* Customer & Rental Period Row */}
          <div className="p-5 sm:px-7 grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-beige bg-surface">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block">
                Billed To
              </span>
              <p className="font-bold text-ink text-base mt-0.5">{savedBooking.customer_name}</p>
              <p className="text-xs text-ink-muted">{savedBooking.customer_phone}</p>
              {savedBooking.customer_address && (
                <p className="text-xs text-ink-muted mt-0.5">{savedBooking.customer_address}</p>
              )}
            </div>

            {isRental && (
              <div className="sm:text-right">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block">
                  Rental Dates
                </span>
                <p className="text-sm font-semibold text-ink mt-0.5">
                  Pickup: {formatHumanDate(savedBooking.rent_date)}
                </p>
                <p className="text-sm font-semibold text-brown">
                  Return Due: {formatHumanDate(savedBooking.due_date)}
                </p>
              </div>
            )}
          </div>

          {/* Itemized Lines */}
          <div className="p-5 sm:px-7">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-beige text-[11px] uppercase tracking-wider text-ink-muted">
                    <th className="pb-2.5 pr-3">Garment</th>
                    <th className="pb-2.5 px-2">Type</th>
                    <th className="pb-2.5 px-2 hidden sm:table-cell">Size</th>
                    <th className="pb-2.5 pl-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-beige/70">
                  {receiptItems.map((it) => {
                    const p = it.piece || {}
                    const itemKind = it.item_kind === 'sale' ? 'sale' : 'rent'
                    return (
                      <tr key={it.id || it.piece_id}>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-ink">{p.name || 'Garment'}</div>
                          <div className="text-xs text-ink-muted">
                            {p.sku ? `${p.sku} · ` : ''}{p.category}
                          </div>
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                              itemKind === 'sale'
                                ? 'bg-cream text-brown border-tan'
                                : 'bg-beige text-ink border-tan/50'
                            }`}
                          >
                            {itemKind === 'sale' ? 'Buy' : 'Rent'}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-xs text-ink-muted hidden sm:table-cell">
                          {p.size || '-'}
                        </td>
                        <td className="py-3 pl-2 text-right font-bold text-ink whitespace-nowrap">
                          {formatInr(it.rent_price)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Bill Charges & Separate Deposit */}
            <div className="mt-5 pt-4 border-t border-beige grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="text-xs text-ink-muted space-y-1">
                {savedBooking.notes && (
                  <p>
                    <strong className="text-ink">Note:</strong> {savedBooking.notes}
                  </p>
                )}
                {(savedBooking.payments || []).length > 0 && (
                  <div>
                    <span className="font-semibold text-ink block mb-0.5">Payments Recorded:</span>
                    {savedBooking.payments.map((pmt) => (
                      <div key={pmt.id} className="text-ink-muted">
                        {formatInr(pmt.amount)} · {pmt.method?.toUpperCase()} ({pmt.purpose})
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-cream rounded-xl border border-beige p-4 space-y-2 text-sm">
                <div className="flex justify-between text-xs text-ink-muted">
                  <span>Bill Subtotal</span>
                  <span className="font-semibold text-ink">{formatInr(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-xs text-ink-muted">
                    <span>Discount</span>
                    <span className="font-semibold text-ink">- {formatInr(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-beige font-bold text-ink">
                  <span>Bill Total (Sale / Rent)</span>
                  <span className="text-brown">{formatInr(chargesTotal)}</span>
                </div>
                <div className="flex justify-between text-xs text-ink-muted">
                  <span>Paid Towards Bill</span>
                  <span className="font-semibold text-brown">{formatInr(paidCharges)}</span>
                </div>
                <div className="flex justify-between text-xs text-ink-muted">
                  <span>Balance Due</span>
                  <span className="font-bold text-ink">{formatInr(balanceDue)}</span>
                </div>

                {isRental && depositExpected > 0 && (
                  <div className="mt-2 pt-2 border-t border-dashed border-tan/60 space-y-1">
                    <div className="flex justify-between text-xs font-bold text-ink">
                      <span>Security Deposit (Refundable)</span>
                      <span className="text-brown-mid">{formatInr(depositExpected)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-ink-muted">
                      <span>Deposit Collected</span>
                      <span>
                        {depositHeld > 0
                          ? `${formatInr(depositHeld)} (Held separately)`
                          : 'Due at pickup'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </article>
      </div>
    )
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            to="/admin/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-brown transition-colors mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </Link>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            New Entry
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted">
            One-screen checkout for rentals, sales, or mixed Rent + Buy bills.
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-ink-muted bg-beige/40 border border-beige px-3 py-1.5 rounded-lg">
          <Sparkles className="w-3.5 h-3.5 text-brown-mid" />
          <span>Tip: Press Enter in item search to add quickly</span>
        </div>
      </div>

      {/* Inline Save Error (preserves all typed inputs verbatim) */}
      {submitError && (
        <div
          role="alert"
          data-testid="new-entry-error"
          className="bg-beige/40 border border-brown/45 text-ink p-4 rounded-xl flex items-start gap-3 text-sm"
        >
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{submitError}</div>
        </div>
      )}

      <form onSubmit={validateAndSubmit} noValidate>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN: Customer -> Item Search & Bill Items -> Dates */}
          <div className="lg:col-span-7 space-y-5">
            {/* 1. CUSTOMER CARD */}
            <section className="bg-surface rounded-xl border border-beige p-4 sm:p-5 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-brown" />
                  1. Customer
                </h2>
                {lookingUpPhone ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <Loader2 className="w-3 h-3 animate-spin" /> Checking...
                  </span>
                ) : matchedCustomer ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-cream text-brown border border-tan">
                    <UserCheck className="w-3 h-3" /> Existing customer · Auto-filled
                  </span>
                ) : phoneDigits.length === 10 ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-beige/40 text-ink-muted border border-beige">
                    <UserPlus className="w-3 h-3" /> New customer
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Mobile Number */}
                <div className="relative">
                  <label htmlFor="entry-mobile" className="block text-xs font-semibold text-ink mb-1">
                    Mobile Number <span className="text-brown">*</span>
                  </label>
                  <input
                    ref={phoneInputRef}
                    id="entry-mobile"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value)
                      setSubmitError(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        if (matchedCustomer && customerName.trim()) {
                          itemSearchInputRef.current?.focus()
                        } else {
                          nameInputRef.current?.focus()
                        }
                      }
                    }}
                    placeholder="10-digit mobile number"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />

                  {customerSuggestions.length > 0 && !matchedCustomer && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-surface border border-beige rounded-xl shadow-lg divide-y divide-beige overflow-hidden">
                      {customerSuggestions.map((cust) => (
                        <button
                          key={cust.id}
                          type="button"
                          onClick={() => handlePickSuggestedCustomer(cust)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-beige/40 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <span className="font-semibold text-ink truncate">{cust.full_name}</span>
                          <span className="font-mono text-ink-muted shrink-0">{cust.phone}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Customer Name */}
                <div>
                  <label htmlFor="entry-name" className="block text-xs font-semibold text-ink mb-1">
                    Customer Name <span className="text-brown">*</span>
                  </label>
                  <input
                    ref={nameInputRef}
                    id="entry-name"
                    type="text"
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value)
                      setSubmitError(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        itemSearchInputRef.current?.focus()
                      }
                    }}
                    placeholder="Full name"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowAddressField((v) => !v)}
                  className="text-xs font-semibold text-brown-mid hover:text-brown cursor-pointer"
                >
                  {showAddressField ? 'Hide optional address' : '+ Add address (optional)'}
                </button>
                {matchedCustomer && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhoneInput('')
                      setMatchedCustomer(null)
                      setCustomerId(null)
                      setCustomerName('')
                      setCustomerAddress('')
                      phoneInputRef.current?.focus()
                    }}
                    className="text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Clear customer
                  </button>
                )}
              </div>

              {showAddressField && (
                <div>
                  <input
                    type="text"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="City / address (optional)"
                    className="w-full px-3.5 py-2 min-h-[42px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />
                </div>
              )}
            </section>

            {/* 2. ITEM SEARCH + LINE ITEMS CARD */}
            <section className="bg-surface rounded-xl border border-beige p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  2. Garment Items ({billItems.length})
                </h2>
                {billItems.length > 0 && (
                  <span className="text-[11px] font-semibold text-ink-muted">
                    Toggle Rent / Buy &amp; edit price per item
                  </span>
                )}
              </div>

              {/* Single Garment Search Input */}
              {catalogError && (
                <div
                  role="alert"
                  className="bg-beige/40 border border-brown/40 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-ink"
                >
                  <span>{catalogError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const validDates = rentDate && dueDate && dueDate >= rentDate
                      refreshPiecesCatalog(
                        validDates ? rentDate : undefined,
                        validDates ? dueDate : undefined
                      )
                    }}
                    className="px-2.5 py-1 rounded-lg bg-surface border border-beige font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                <input
                  ref={itemSearchInputRef}
                  id="entry-item-search"
                  type="text"
                  value={itemQuery}
                  onFocus={() => setSearchDropdownOpen(true)}
                  onBlur={() => window.setTimeout(() => setSearchDropdownOpen(false), 180)}
                  onChange={(e) => {
                    setItemQuery(e.target.value)
                    setSearchDropdownOpen(true)
                  }}
                  onKeyDown={handleItemSearchKeyDown}
                  placeholder="Type item code (SKU) or name... Press Enter to add"
                  aria-label="Search garment by SKU code or name"
                  className="w-full pl-10 pr-10 py-2.5 min-h-[46px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                />
                {searchingPieces && (
                  <Loader2 className="w-4 h-4 animate-spin text-brown absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}

                {searchDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Matching garments"
                    className="absolute z-30 left-0 right-0 mt-1.5 bg-surface border border-beige rounded-xl shadow-xl max-h-72 overflow-y-auto divide-y divide-beige"
                  >
                    {searchResults.length === 0 ? (
                      <div className="p-4 text-xs text-ink-muted text-center">
                        {itemQuery.trim()
                          ? `No garments matching "${itemQuery.trim()}".`
                          : 'Start typing a garment name or SKU code...'}
                      </div>
                    ) : (
                      searchResults.map((piece, idx) => {
                        const alreadyAdded = billItems.some((it) => it.piece.id === piece.id)
                        const blockReason = getPieceBlockReason(piece)
                        const stock = Math.max(
                          0,
                          Number(piece.stock_quantity ?? (piece.is_sold_out ? 0 : 1))
                        )
                        const overlaps = Array.isArray(piece.overlapping_bookings)
                          ? piece.overlapping_bookings
                          : []
                        const hasDateClash = overlaps.length >= stock && overlaps[0]
                        const disabled = Boolean(blockReason || alreadyAdded)
                        const rentVal = getPieceDefaultRentPrice(piece)
                        const buyVal = getPieceDefaultBuyPrice(piece)
                        const highlighted = idx === highlightedIdx

                        return (
                          <button
                            key={piece.id}
                            type="button"
                            disabled={disabled}
                            onMouseDown={(ev) => {
                              // Select before blur fires on input
                              ev.preventDefault()
                              if (!disabled) addPieceToBill(piece)
                            }}
                            className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                              disabled
                                ? 'bg-cream/40 opacity-65 cursor-not-allowed'
                                : highlighted
                                  ? 'bg-beige/50 cursor-pointer'
                                  : 'hover:bg-cream cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-lg bg-brown overflow-hidden border border-beige flex items-center justify-center shrink-0">
                                {piece.photo_url ? (
                                  <img
                                    src={photoUrl(piece.photo_url, 240)}
                                    alt={piece.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <GarmentPlaceholder compact />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {piece.sku && (
                                    <span className="font-mono text-[11px] font-bold text-brown bg-beige/50 px-1.5 py-0.5 rounded">
                                      {piece.sku}
                                    </span>
                                  )}
                                  <span className="font-semibold text-sm text-ink truncate">
                                    {piece.name}
                                  </span>
                                </div>
                                <div className="text-[11px] text-ink-muted flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span>{piece.category}</span>
                                  <span>·</span>
                                  <span>Size {piece.size || 'Free'}</span>
                                  {hasDateClash && (
                                    <span className="text-brown font-semibold">
                                      · Booked {overlaps[0].booking_no} ({overlaps[0].rent_date} to{' '}
                                      {overlaps[0].due_date})
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="text-right shrink-0 space-y-0.5">
                              {alreadyAdded ? (
                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-beige/40 border border-beige text-ink-muted">
                                  Added
                                </span>
                              ) : blockReason ? (
                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-beige/40 border border-brown/40 text-ink">
                                  {blockReason}
                                </span>
                              ) : (
                                <div className="text-[11px] font-semibold text-ink">
                                  {rentVal > 0 && <div>Rent {formatInr(rentVal)}</div>}
                                  {buyVal > 0 && (
                                    <div className="text-brown">Buy {formatInr(buyVal)}</div>
                                  )}
                                </div>
                              )}
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Added Line Items */}
              {billItems.length === 0 ? (
                <div className="p-5 rounded-xl border border-dashed border-beige bg-cream/40 text-center text-xs text-ink-muted">
                  Search by item code or name above and press <strong className="text-ink">Enter</strong> (or tap) to add garments to this bill.
                </div>
              ) : (
                <div className="space-y-3" data-testid="bill-items-list">
                  {billItems.map((line) => {
                    const p = line.piece
                    const canRent = p.available_for_rent !== false
                    const canBuy = p.available_for_sale !== false
                    const conflictText = getLineConflict(line)

                    return (
                      <div
                        key={p.id}
                        data-testid={`bill-item-${p.sku || p.id}`}
                        className={`p-3.5 rounded-xl border space-y-2.5 ${
                          conflictText
                            ? 'bg-beige/40 border-brown/50'
                            : 'bg-cream/50 border-beige'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-lg bg-brown overflow-hidden border border-beige flex items-center justify-center shrink-0">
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
                              <div className="font-bold text-sm text-ink truncate">{p.name}</div>
                              <div className="text-xs text-ink-muted flex flex-wrap items-center gap-1.5">
                                {p.sku && <span className="font-mono font-semibold">{p.sku}</span>}
                                {p.sku && <span>·</span>}
                                <span>Size {p.size || 'Free'}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-between sm:justify-end">
                            {/* Rent / Buy Toggle */}
                            <div
                              role="group"
                              aria-label={`Mode for ${p.name}`}
                              className="inline-flex rounded-lg border border-beige bg-surface p-0.5 shrink-0"
                            >
                              <button
                                type="button"
                                disabled={!canRent}
                                onClick={() => handleToggleItemMode(p.id, 'rent')}
                                className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-bold transition-colors ${
                                  !canRent
                                    ? 'opacity-40 cursor-not-allowed text-ink-muted'
                                    : line.mode === 'rent'
                                      ? 'bg-tan text-ink shadow-xs cursor-pointer'
                                      : 'text-ink-muted hover:text-ink cursor-pointer'
                                }`}
                              >
                                Rent
                              </button>
                              <button
                                type="button"
                                disabled={!canBuy}
                                onClick={() => handleToggleItemMode(p.id, 'sale')}
                                className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-bold transition-colors ${
                                  !canBuy
                                    ? 'opacity-40 cursor-not-allowed text-ink-muted'
                                    : line.mode === 'sale'
                                      ? 'bg-brown text-white shadow-xs cursor-pointer'
                                      : 'text-ink-muted hover:text-ink cursor-pointer'
                                }`}
                              >
                                Buy
                              </button>
                            </div>

                            {/* Editable Price */}
                            <div className="relative w-28 shrink-0">
                              <IndianRupee className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                step="50"
                                aria-label={`Price for ${p.name}`}
                                value={line.price}
                                onChange={(e) => handleUpdateItemPrice(p.id, e.target.value)}
                                className="w-full pl-7 pr-2.5 py-1.5 min-h-[38px] rounded-lg border border-beige bg-surface text-sm font-bold text-ink text-right focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                              />
                            </div>

                            <button
                              type="button"
                              aria-label={`Remove ${p.name}`}
                              onClick={() => handleRemoveItem(p.id)}
                              className="p-2 min-h-[38px] min-w-[38px] rounded-lg text-ink-muted hover:text-brown hover:bg-beige/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {conflictText && (
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink pt-1 border-t border-brown/25">
                            <AlertTriangle className="w-3.5 h-3.5 text-brown shrink-0" />
                            <span>{conflictText}</span>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {/* 3. RENTAL DATES CARD (Auto-shown whenever bill has any Rent item) */}
            {hasRentItems && (
              <section className="bg-surface rounded-xl border border-beige p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brown" />
                    3. Rental Dates
                  </h2>
                  <span className="text-[11px] text-ink-muted">
                    {rentDate <= todayIst ? 'Starts immediately' : 'Future reservation'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="entry-pickup-date" className="block text-xs font-semibold text-ink mb-1">
                      Pickup Date <span className="text-brown">*</span>
                    </label>
                    <input
                      id="entry-pickup-date"
                      type="date"
                      value={rentDate}
                      onChange={(e) => handleRentDateChange(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="entry-return-date" className="block text-xs font-semibold text-ink mb-1">
                      Return Due Date <span className="text-brown">*</span>
                    </label>
                    <input
                      id="entry-return-date"
                      type="date"
                      value={dueDate}
                      min={rentDate}
                      onChange={(e) => {
                        dueManuallyEditedRef.current = true
                        setDueDate(e.target.value)
                        setSubmitError(null)
                      }}
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                    />
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* RIGHT COLUMN: Live Totals, Separate Security Deposit & 1-Tap Payment */}
          <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-5">
            <section className="bg-surface rounded-xl border border-beige p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-beige pb-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Payment &amp; Bill Summary
                </h2>
                {billItems.length > 0 && (
                  <TransactionKindBadge
                    kind={
                      hasRentItems && hasSaleItems ? 'mixed' : hasRentItems ? 'rent' : 'sale'
                    }
                  />
                )}
              </div>

              {/* Charges Block */}
              <div className="space-y-2.5 text-sm">
                {hasRentItems && hasSaleItems && (
                  <div className="flex justify-between text-xs text-ink-muted">
                    <span>Rent + Buy Breakdown</span>
                    <span>
                      Rent {formatInr(financials.rentSubtotal)} + Buy {formatInr(financials.saleSubtotal)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Subtotal</span>
                  <span className="font-bold text-ink">{formatInr(financials.subtotal)}</span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="entry-discount" className="text-ink-muted shrink-0">
                    Discount (₹)
                  </label>
                  <input
                    id="entry-discount"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="50"
                    value={discountInput}
                    onChange={(e) => {
                      setDiscountInput(e.target.value)
                      setSubmitError(null)
                    }}
                    placeholder="0"
                    className="w-28 px-3 py-1.5 min-h-[38px] rounded-lg border border-beige bg-surface text-sm font-semibold text-ink text-right focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-beige">
                  <span className="font-bold text-ink">Net Bill Amount</span>
                  <span className="font-extrabold text-xl text-brown" data-testid="net-bill-amount">
                    {formatInr(financials.netBill)}
                  </span>
                </div>

                {/* Advance / Paid Towards Bill */}
                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="entry-advance" className="font-semibold text-ink shrink-0">
                      Advance / Paid Now (₹)
                    </label>
                    <input
                      id="entry-advance"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="50"
                      value={advanceInput}
                      onChange={(e) => {
                        setAdvanceInput(e.target.value)
                        setSubmitError(null)
                      }}
                      placeholder="0"
                      className="w-28 px-3 py-1.5 min-h-[40px] rounded-lg border border-beige bg-surface text-sm font-bold text-ink text-right focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                    />
                  </div>

                  {/* Quick Advance Presets */}
                  <div className="flex flex-wrap gap-1.5 justify-end">
                    <button
                      type="button"
                      onClick={() => setAdvanceInput(String(financials.netBill))}
                      className="px-2.5 py-1 rounded-lg bg-beige/40 hover:bg-beige/40 border border-beige text-[11px] font-semibold text-ink cursor-pointer"
                    >
                      Full ({formatInr(financials.netBill)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdvanceInput(String(Math.round(financials.netBill / 2)))}
                      className="px-2.5 py-1 rounded-lg bg-beige/40 hover:bg-beige/40 border border-beige text-[11px] font-semibold text-ink cursor-pointer"
                    >
                      50% ({formatInr(Math.round(financials.netBill / 2))})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdvanceInput('')}
                      className="px-2.5 py-1 rounded-lg bg-beige/40 hover:bg-beige/40 border border-beige text-[11px] font-semibold text-ink-muted cursor-pointer"
                    >
                      ₹0
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-beige/60">
                  <span className="text-ink-muted font-medium">Balance Due (Charges)</span>
                  <span
                    data-testid="balance-due"
                    className={`font-bold ${
                      financials.balanceDue > 0 ? 'text-ink' : 'text-brown'
                    }`}
                  >
                    {formatInr(financials.balanceDue)}
                  </span>
                </div>
              </div>

              {/* Strictly Separate Security Deposit Block (Only when bill has Rental items) */}
              {hasRentItems && (
                <div
                  data-testid="separate-deposit-panel"
                  className="p-3.5 rounded-xl bg-cream border border-tan/50 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-brown-mid shrink-0" />
                      Security Deposit (Refundable)
                    </span>
                    <input
                      id="entry-deposit"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="100"
                      aria-label="Refundable security deposit amount"
                      value={depositInput}
                      onChange={(e) => {
                        depositManuallyEditedRef.current = true
                        setDepositInput(e.target.value)
                        setSubmitError(null)
                      }}
                      className="w-28 px-3 py-1.5 min-h-[38px] rounded-lg border border-tan/50 bg-surface text-sm font-bold text-ink text-right focus:ring-2 focus:ring-tan focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] text-ink-muted">
                      Held separately from sale/rent charges.
                    </span>
                    {financials.depositAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => setDepositCollectedNow((v) => !v)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 cursor-pointer transition-colors ${
                          depositCollectedNow
                            ? 'bg-cream text-brown border-tan'
                            : 'bg-surface text-ink-muted border-beige'
                        }`}
                      >
                        {depositCollectedNow ? 'Collecting Now ✓' : 'Collect at Pickup'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* One-Tap Payment Mode Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Payment Mode (1-Tap)
                </span>
                <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Payment mode">
                  {PAYMENT_MODES.map((mode) => {
                    const active = paymentMethod === mode.value
                    return (
                      <button
                        key={mode.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setPaymentMethod(mode.value)}
                        className={`px-2 py-2.5 min-h-[44px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-brown text-white border-brown shadow-xs'
                            : 'bg-beige/40 text-ink border-beige hover:border-brown/40'
                        }`}
                      >
                        {mode.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Collect Now Cash-Drawer Breakdown */}
              <div className="p-3 rounded-xl bg-beige/40 border border-beige flex items-center justify-between text-xs">
                <span className="font-semibold text-ink">
                  Collect Now ({PAYMENT_MODES.find((m) => m.value === paymentMethod)?.label})
                </span>
                <span className="font-extrabold text-base text-ink">
                  {formatInr(financials.collectNowTotal)}
                </span>
              </div>

              {/* Optional Note */}
              <div>
                {!showNotesField ? (
                  <button
                    type="button"
                    onClick={() => setShowNotesField(true)}
                    className="text-xs font-semibold text-brown-mid hover:text-brown cursor-pointer"
                  >
                    + Add bill note (alteration / ID note)
                  </button>
                ) : (
                  <input
                    type="text"
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="Alteration, special instructions, or note..."
                    className="w-full px-3.5 py-2 min-h-[42px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                data-testid="save-bill-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[48px] bg-brown hover:bg-brown-mid text-white font-bold text-sm rounded-xl shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving Bill...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Save &amp; Generate Bill
                  </>
                )}
              </button>

              {billItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetNewEntry}
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Reset Draft
                </button>
              )}
            </section>
          </div>
        </div>
      </form>
    </div>
  )
}
