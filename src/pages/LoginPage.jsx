import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mail, Lock, Eye, EyeOff, AlertCircle, ArrowRight, ShieldCheck, Loader2 } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { SHOP_CONFIG } from '../config/shop'
import BrandLogo from '../components/ui/BrandLogo'
import { formatErrorMessage } from '../lib/httpClient'
import { INVALID_CREDENTIALS_MESSAGE, validateLoginCredentials } from '../lib/authValidation'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [mfaStep, setMfaStep] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)

  const { user, loading: authLoading, authError, retryAuth, login } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!authLoading && user) {
      navigate('/admin/dashboard', { replace: true })
    }
  }, [authLoading, user, navigate])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submittingRef.current) return

    const validation = validateLoginCredentials({ email, password, mfaStep, totpCode })
    if (validation.trimmedEmail && validation.trimmedEmail !== email) {
      setEmail(validation.trimmedEmail)
    }
    if (!validation.valid) {
      setFieldErrors(validation.errors)
      setError(null)
      return
    }

    submittingRef.current = true
    setFieldErrors({})
    setError(null)
    setSubmitting(true)

    try {
      const result = await login(
        validation.trimmedEmail,
        validation.rawPassword,
        mfaStep ? totpCode.trim() : undefined
      )
      if (result?.mfaRequired) {
        setMfaStep(true)
        setTotpCode('')
        return
      }
      navigate('/admin/dashboard', { replace: true })
    } catch (err) {
      setError(
        err?.status === 401
          ? INVALID_CREDENTIALS_MESSAGE
          : formatErrorMessage(err, INVALID_CREDENTIALS_MESSAGE)
      )
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleRetryAuth = () => {
    setError(null)
    retryAuth()
  }

  return (
    <div className="min-h-[100dvh] bg-ivory flex flex-col items-center justify-center px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto">
      <div className="w-full max-w-[420px] my-auto space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <div className="flex justify-center">
            <BrandLogo size="login" variant="circle" />
          </div>
          <h1 className="sr-only">
            {SHOP_CONFIG.name} — {SHOP_CONFIG.tagline}
          </h1>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface border border-sand text-[11px] font-medium text-ink-muted">
            <span className="w-1.5 h-1.5 rounded-full bg-gold flex-shrink-0" aria-hidden="true" />
            <span>{SHOP_CONFIG.city}</span>
            {SHOP_CONFIG.instagram && (
              <>
                <span aria-hidden="true">·</span>
                <span>{SHOP_CONFIG.instagram}</span>
              </>
            )}
          </div>
        </div>

        {/* Off-White Card */}
        <div className="bg-surface p-6 sm:p-7 rounded-2xl border border-sand shadow-[0_12px_36px_-16px_rgba(36,26,19,0.14)] space-y-5 text-left">
          <div className="flex items-center justify-between gap-2.5 border-b border-sand pb-4 text-left">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-maroon flex-shrink-0" />
              <h2 className="font-display font-bold text-ink text-xl text-left">Owner Login</h2>
            </div>
            <span className="h-1 w-8 rounded-full bg-gold/70 flex-shrink-0" aria-hidden="true" />
          </div>

          {authError && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 p-3.5 rounded-xl flex items-center justify-between gap-2.5 text-xs font-semibold text-left">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-amber-800" />
                <span>{authError}</span>
              </div>
              <button
                type="button"
                onClick={handleRetryAuth}
                className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 rounded-lg font-semibold cursor-pointer flex-shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 text-rose-800 p-3.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-left"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-700" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-5 text-left">
            <div>
              <label htmlFor="owner-email" className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                Owner Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-ink-muted" />
                <input
                  id="owner-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="owner@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }))
                    if (error) setError(null)
                  }}
                  onFocus={(e) => {
                    if (window.innerWidth < 1024) {
                      e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'owner-email-error' : undefined}
                  autoFocus
                  className={`w-full pl-10 pr-4 py-2.5 min-h-[44px] text-base lg:text-sm bg-white border rounded-xl focus:ring-2 focus:outline-none text-ink placeholder:text-ink-muted font-medium ${
                    fieldErrors.email
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-sand focus:ring-maroon/25 focus:border-maroon'
                  }`}
                />
              </div>
              {fieldErrors.email && (
                <p id="owner-email-error" role="alert" className="mt-1.5 text-xs font-semibold text-rose-700">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="owner-password" className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-ink-muted" />
                <input
                  id="owner-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password..."
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }))
                    if (error) setError(null)
                  }}
                  onFocus={(e) => {
                    if (window.innerWidth < 1024) {
                      e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'owner-password-error' : undefined}
                  className={`w-full pl-10 pr-12 py-2.5 min-h-[44px] text-base lg:text-sm bg-white border rounded-xl focus:ring-2 focus:outline-none text-ink placeholder:text-ink-muted font-medium ${
                    fieldErrors.password
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-sand focus:ring-maroon/25 focus:border-maroon'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-ink-muted hover:text-maroon transition-colors cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p id="owner-password-error" role="alert" className="mt-1.5 text-xs font-semibold text-rose-700">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {mfaStep && (
              <div>
                <label htmlFor="owner-totp" className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                  Authenticator Code (6 digits)
                </label>
                <input
                  id="owner-totp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  placeholder="000000"
                  value={totpCode}
                  onChange={(e) => {
                    setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    if (fieldErrors.totpCode) setFieldErrors((prev) => ({ ...prev, totpCode: undefined }))
                  }}
                  aria-invalid={Boolean(fieldErrors.totpCode)}
                  aria-describedby={fieldErrors.totpCode ? 'owner-totp-error' : undefined}
                  autoFocus
                  className={`w-full px-4 py-2.5 min-h-[44px] text-base lg:text-sm tracking-[0.35em] text-center bg-white border rounded-xl focus:ring-2 focus:outline-none text-ink font-semibold ${
                    fieldErrors.totpCode
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-sand focus:ring-maroon/25 focus:border-maroon'
                  }`}
                />
                {fieldErrors.totpCode && (
                  <p id="owner-totp-error" role="alert" className="mt-1.5 text-xs font-semibold text-rose-700">
                    {fieldErrors.totpCode}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] bg-maroon hover:bg-maroon-hover disabled:opacity-50 text-white font-semibold text-sm rounded-xl shadow-sm transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>{mfaStep ? 'Verify & Sign in' : 'Sign in'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer Note */}
        <p className="text-center text-xs text-ink-muted font-medium">
          {SHOP_CONFIG.name} · Protected Store Management Portal
        </p>
      </div>
    </div>
  )
}
