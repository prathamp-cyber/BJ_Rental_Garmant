import React, { useState, useEffect, useRef } from 'react'
import { ShieldAlert, Mail, Lock, Eye, EyeOff, AlertCircle, Loader2 } from 'lucide-react'
import { formatErrorMessage } from '../../lib/httpClient'
import { INVALID_CREDENTIALS_MESSAGE, validateLoginCredentials } from '../../lib/authValidation'

export default function ReauthModal({
  open,
  defaultEmail = '',
  onSuccessLogin,
  onSignOutRedirect,
}) {
  const [email, setEmail] = useState(defaultEmail)
  const [password, setPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [mfaStep, setMfaStep] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const passwordInputRef = useRef(null)

  useEffect(() => {
    if (open) {
      setEmail((prev) => prev || defaultEmail || '')
      setPassword('')
      setTotpCode('')
      setMfaStep(false)
      setFieldErrors({})
      setError(null)
      setShowPassword(false)
      setTimeout(() => {
        passwordInputRef.current?.focus()
      }, 50)
    }
  }, [open, defaultEmail])

  if (!open) return null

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
      const result = await onSuccessLogin(
        validation.trimmedEmail,
        validation.rawPassword,
        mfaStep ? totpCode.trim() : undefined
      )
      if (result?.mfaRequired) {
        setMfaStep(true)
        setTotpCode('')
        return
      }
      setPassword('')
      setTotpCode('')
      setMfaStep(false)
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

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-ink/60 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reauth-modal-title"
    >
      <div className="w-full max-w-md bg-surface rounded-2xl border border-sand shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-auto">
        <div className="p-5 sm:p-6 border-b border-sand flex items-start gap-3 bg-amber-50/60">
          <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0 border border-amber-200">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 id="reauth-modal-title" className="font-display text-lg font-bold text-ink">
              Session Expired
            </h2>
            <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
              Your admin session timed out. Sign in again below — your unsaved form changes are safe and stay open behind this dialog.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 sm:p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-xl flex items-start gap-2.5 text-xs font-semibold"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-700" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="reauth-email" className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
              Owner Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-ink-muted" />
              <input
                id="reauth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }))
                  if (error) setError(null)
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'reauth-email-error' : undefined}
                placeholder="owner@example.com"
                className={`w-full pl-10 pr-4 py-2.5 bg-ivory-soft border rounded-xl text-sm text-ink placeholder:text-ink-muted/60 focus:outline-none focus:ring-2 min-h-[44px] ${
                  fieldErrors.email
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-sand focus:ring-maroon/20 focus:border-maroon'
                }`}
              />
            </div>
            {fieldErrors.email && (
              <p id="reauth-email-error" role="alert" className="mt-1.5 text-xs font-semibold text-rose-700">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reauth-password" className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-ink-muted" />
              <input
                ref={passwordInputRef}
                id="reauth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }))
                  if (error) setError(null)
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'reauth-password-error' : undefined}
                placeholder="Enter password"
                className={`w-full pl-10 pr-11 py-2.5 bg-ivory-soft border rounded-xl text-sm text-ink placeholder:text-ink-muted/60 focus:outline-none focus:ring-2 min-h-[44px] ${
                  fieldErrors.password
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-sand focus:ring-maroon/20 focus:border-maroon'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-ink-muted hover:text-ink cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {fieldErrors.password && (
              <p id="reauth-password-error" role="alert" className="mt-1.5 text-xs font-semibold text-rose-700">
                {fieldErrors.password}
              </p>
            )}
          </div>

          {mfaStep && (
            <div>
              <label htmlFor="reauth-totp" className="block text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                Authenticator Code (6 digits)
              </label>
              <input
                id="reauth-totp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full px-4 py-2.5 bg-ivory-soft border border-sand rounded-xl text-sm tracking-[0.35em] text-center text-ink font-semibold focus:outline-none focus:ring-2 focus:ring-maroon/20 focus:border-maroon min-h-[44px]"
              />
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2">
            <button
              type="button"
              onClick={onSignOutRedirect}
              disabled={submitting}
              className="px-4 py-2.5 rounded-xl border border-sand text-xs font-semibold text-ink-muted hover:text-ink hover:bg-ivory-soft transition-colors min-h-[44px] cursor-pointer disabled:opacity-50"
            >
              Sign out instead
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-maroon hover:bg-maroon-hover text-white text-sm font-semibold shadow-sm transition-colors min-h-[44px] cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                'Sign In & Continue'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
