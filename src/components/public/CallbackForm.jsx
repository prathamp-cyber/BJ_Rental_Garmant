import React, { useState, useRef, useEffect } from 'react'
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react'
import { publicApi } from '../../lib/publicApi'
import { formatErrorMessage } from '../../lib/httpClient'
import { sanitizePhoneInput } from '../../lib/phone'
import { trackContactSubmit, trackProductEnquiry } from '../../lib/analytics'

function buildDefaultMessage(pieceName, intent) {
  if (!pieceName) return ''
  if (intent === 'buy') {
    return `Hello, I would like to buy "${pieceName}".`
  }
  if (intent === 'rent') {
    return `Hello, I would like to rent "${pieceName}".`
  }
  return `Hello, I would like details about "${pieceName}".`
}

export default function CallbackForm({
  pieceSlug = null,
  pieceName = '',
  source = 'callback_request',
  intent = null,
  onSuccess,
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState(() => buildDefaultMessage(pieceName, intent))
  const [website, setWebsite] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [submitted, setSubmitted] = useState(false)
  const submittingRef = useRef(false)
  const touchedMsgRef = useRef(false)

  useEffect(() => {
    if (!touchedMsgRef.current) {
      setMessage(buildDefaultMessage(pieceName, intent))
    }
  }, [pieceName, intent])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submittingRef.current) return
    setError(null)

    const cleanName = name.trim()
    if (cleanName.length < 2 || cleanName.length > 80) {
      setError('Please enter your full name (at least 2 characters).')
      return
    }

    const digits = phone.replace(/\D/g, '')
    const tenDigit =
      digits.length === 10
        ? digits
        : digits.length === 11 && digits.startsWith('0')
          ? digits.slice(1)
          : digits.length === 12 && digits.startsWith('91')
            ? digits.slice(2)
            : ''
    if (!/^[6-9]\d{9}$/.test(tenDigit)) {
      setError('Please enter a valid 10-digit Indian mobile number.')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    try {
      await publicApi.submitEnquiry({
        name: cleanName,
        phone,
        message: message.trim() || null,
        piece_slug: pieceSlug || null,
        source,
        intent: intent || null,
        website,
      })
      setSubmitted(true)
      if (pieceSlug) {
        trackProductEnquiry(pieceSlug, intent || 'general', 'callback')
      } else {
        trackContactSubmit(source, intent || '')
      }
      onSuccess?.()
    } catch (err) {
      setError(formatErrorMessage(err, 'Could not send enquiry right now. Please try again.'))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  if (submitted) {
    return (
      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 text-center space-y-2">
        <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
        <h3 className="font-display text-xl font-bold text-emerald-950">
          Thank you — callback requested
        </h3>
        <p className="text-sm text-emerald-900">
          Our boutique team will reach out to you shortly on your mobile number.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <div
          role="alert"
          className="bg-ivory-soft border border-maroon/40 text-ink p-3 rounded-xl flex items-center gap-2 text-xs sm:text-sm font-medium"
        >
          <AlertCircle className="w-4 h-4 text-maroon flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Hidden honeypot */}
      <div className="absolute -left-[9999px] opacity-0 pointer-events-none" aria-hidden="true">
        <label htmlFor={`hp-${pieceSlug || 'general'}`}>Website</label>
        <input
          id={`hp-${pieceSlug || 'general'}`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          className="sr-only opacity-0 pointer-events-none"
        />
      </div>

      <div>
        <label
          htmlFor={`enq-name-${pieceSlug || 'general'}`}
          className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1"
        >
          Your Name <span className="text-maroon">*</span>
        </label>
        <input
          id={`enq-name-${pieceSlug || 'general'}`}
          type="text"
          required
          autoComplete="name"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => {
            if (window.innerWidth < 1024) {
              e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
          }}
          placeholder="e.g. Aarav Patel"
          className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-sand bg-surface text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor={`enq-phone-${pieceSlug || 'general'}`}
          className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1"
        >
          Mobile Number <span className="text-maroon">*</span>
        </label>
        <input
          id={`enq-phone-${pieceSlug || 'general'}`}
          type="tel"
          required
          autoComplete="tel"
          inputMode="numeric"
          maxLength={10}
          pattern="\d{10}"
          value={phone}
          onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
          onFocus={(e) => {
            if (window.innerWidth < 1024) {
              e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
          }}
          placeholder="10-digit mobile number"
          className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-sand bg-surface text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor={`enq-msg-${pieceSlug || 'general'}`}
          className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1"
        >
          Message (Optional)
        </label>
        <textarea
          id={`enq-msg-${pieceSlug || 'general'}`}
          rows={3}
          maxLength={500}
          value={message}
          onChange={(e) => {
            touchedMsgRef.current = true
            setMessage(e.target.value)
          }}
          onFocus={(e) => {
            if (window.innerWidth < 1024) {
              e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
          }}
          placeholder="Preferred size, occasion, or questions..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-sand bg-surface text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="btn-interactive w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl bg-maroon hover:bg-maroon-hover text-white font-semibold text-sm shadow-sm disabled:opacity-50 cursor-pointer"
      >
        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
        {submitting ? 'Sending request...' : 'Request a Callback'}
      </button>
    </form>
  )
}
