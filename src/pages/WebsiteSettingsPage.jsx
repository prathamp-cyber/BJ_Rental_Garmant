import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Save, Loader2, RefreshCw, AlertCircle, Info, Upload, Trash2, QrCode } from 'lucide-react'
import { api, photoUrl } from '../lib/api'
import { clearPublicApiCache } from '../lib/publicApi'
import { SHOP_CONFIG } from '../config/shop'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'

const EMPTY_SETTINGS = {
  shop_name: '',
  tagline: '',
  phone: '',
  whatsapp_number: '',
  email: '',
  address: '',
  city: '',
  opening_hours: '',
  maps_url: '',
  instagram_url: '',
  about_text: '',
  hero_fallback_headline: '',
  hero_fallback_subtext: '',
  show_rent_section: true,
  show_prices_publicly: false,
  payment_qr_key: '',
  payment_qr_url: '',
  payment_instructions: '',
}

function normalizeSettings(data = {}) {
  return {
    shop_name: data.shop_name ?? '',
    tagline: data.tagline ?? '',
    phone: data.phone ?? '',
    whatsapp_number: data.whatsapp_number ?? '',
    email: data.email ?? '',
    address: data.address ?? '',
    city: data.city ?? '',
    opening_hours: data.opening_hours ?? '',
    maps_url: data.maps_url ?? '',
    instagram_url: data.instagram_url ?? '',
    about_text: data.about_text ?? '',
    hero_fallback_headline: data.hero_fallback_headline ?? '',
    hero_fallback_subtext: data.hero_fallback_subtext ?? '',
    show_rent_section: Boolean(data.show_rent_section ?? true),
    show_prices_publicly: Boolean(data.show_prices_publicly ?? false),
    payment_qr_key: data.payment_qr_key ?? '',
    payment_qr_url: data.payment_qr_url ?? '',
    payment_instructions: data.payment_instructions ?? '',
  }
}

function isValidHttpUrl(val) {
  if (!val) return true
  try {
    const u = new URL(val)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export default function WebsiteSettingsPage() {
  const toast = useToast()
  const [formData, setFormData] = useState(EMPTY_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingQr, setUploadingQr] = useState(false)
  const [qrProgress, setQrProgress] = useState(null)
  const [sessionQrFileId, setSessionQrFileId] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const [isDirty, setIsDirty] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const activeControllerRef = useRef(null)
  const savingRef = useRef(false)

  const loadSettings = useCallback(async ({ silent = false } = {}) => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort()
    }
    const controller = new AbortController()
    activeControllerRef.current = controller

    if (!silent) {
      setLoading(true)
    }
    setLoadError(null)
    try {
      const data = await api.getSiteSettings({ signal: controller.signal })
      if (activeControllerRef.current !== controller) return
      if (data) {
        setFormData(normalizeSettings(data))
        setIsDirty(false)
      }
    } catch (err) {
      if (isAbortError(err) || activeControllerRef.current !== controller) return
      setLoadError(formatErrorMessage(err, 'Failed to load site settings.'))
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    loadSettings()
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort()
      }
    }
  }, [loadSettings])

  useFocusAndSyncRefresh(
    () => loadSettings({ silent: true }),
    { pause: isDirty || saving || uploadingQr }
  )

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
    setIsDirty(true)
    setSaveError(null)
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }))
    }
  }

  const validate = () => {
    const errs = {}
    if (!formData.shop_name.trim()) {
      errs.shop_name = 'Shop name is required.'
    }
    if (formData.phone.trim()) {
      const digits = formData.phone.replace(/\D/g, '')
      if (digits.length < 10 || digits.length > 15) {
        errs.phone = 'Enter a valid phone number (10 to 15 digits).'
      }
    }
    if (formData.whatsapp_number.trim()) {
      const digits = formData.whatsapp_number.replace(/\D/g, '')
      if (digits.length < 10 || digits.length > 15) {
        errs.whatsapp_number = 'Enter WhatsApp digits with country code (e.g. 919876543210).'
      }
    }
    if (formData.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errs.email = 'Enter a valid email address.'
    }
    if (!isValidHttpUrl(formData.maps_url.trim())) {
      errs.maps_url = 'Google Maps URL must start with http:// or https://'
    }
    if (!isValidHttpUrl(formData.instagram_url.trim())) {
      errs.instagram_url = 'Instagram URL must start with http:// or https://'
    }
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (savingRef.current) return
    if (!validate()) return

    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const payload = {
        shop_name: formData.shop_name.trim(),
        tagline: formData.tagline.trim(),
        phone: formData.phone.trim(),
        whatsapp_number: formData.whatsapp_number.replace(/^\+/, '').trim(),
        email: formData.email.trim(),
        address: formData.address.trim(),
        city: formData.city.trim(),
        opening_hours: formData.opening_hours.trim(),
        maps_url: formData.maps_url.trim(),
        instagram_url: formData.instagram_url.trim(),
        about_text: formData.about_text.trim(),
        hero_fallback_headline: formData.hero_fallback_headline.trim(),
        hero_fallback_subtext: formData.hero_fallback_subtext.trim(),
        show_rent_section: Boolean(formData.show_rent_section),
        show_prices_publicly: Boolean(formData.show_prices_publicly),
        payment_qr_key: formData.payment_qr_key || null,
        payment_instructions: formData.payment_instructions.trim(),
      }
      const updated = await api.updateSiteSettings(payload)
      setFormData((prev) => normalizeSettings({ ...prev, ...updated }))
      setIsDirty(false)
      setSessionQrFileId(null)
      clearPublicApiCache()
      toast.success('Site settings saved and published to the storefront configuration.')
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to save site settings.')
      setSaveError(msg)
      toast.error(msg)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="py-16 text-center">
        <RefreshCw className="w-8 h-8 animate-spin text-brown mx-auto mb-3" />
        <p className="text-sm text-ink-muted">Loading website settings...</p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink tracking-tight">Site Settings</h1>
        <p className="text-sm text-ink-muted">
          Configure public storefront details, contact links, and homepage copy.
        </p>
      </div>

      {/* Empty-field behavior notice */}
      <div className="bg-beige/40 border border-beige text-ink p-4 rounded-xl flex items-start gap-3 text-sm">
        <Info className="w-5 h-5 text-brown-mid flex-shrink-0 mt-0.5" />
        <span>
          Any contact or social field left empty is <strong>simply hidden on the public website</strong>—never shown as a placeholder.
        </span>
      </div>

      {loadError && (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span className="flex-1">{loadError}</span>
          <button
            type="button"
            onClick={loadSettings}
            className="px-3.5 py-2 min-h-[44px] bg-surface border border-beige hover:bg-cream rounded-lg text-xs font-semibold cursor-pointer"
          >
            Reload
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-surface rounded-xl border border-beige p-5 sm:p-8 shadow-sm space-y-6"
      >
        {saveError && (
          <div role="alert" className="bg-beige/40 border border-brown/40 text-ink p-3.5 rounded-xl flex items-center gap-2.5 text-sm font-medium">
            <AlertCircle className="w-4 h-4 text-brown flex-shrink-0" />
            <span>{saveError}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Shop Name <span className="text-brown">*</span>
            </label>
            <input
              type="text"
              name="shop_name"
              value={formData.shop_name}
              onChange={handleChange}
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
            {fieldErrors.shop_name && (
              <p className="text-xs font-semibold text-brown mt-1">{fieldErrors.shop_name}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1">City</label>
            <input
              type="text"
              name="city"
              value={formData.city}
              onChange={handleChange}
              placeholder="e.g. Sample City, State"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-ink mb-1">Tagline</label>
          <input
            type="text"
            name="tagline"
            value={formData.tagline}
            onChange={handleChange}
            className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Phone</label>
            <input
              type="tel"
              name="phone"
              inputMode="tel"
              value={formData.phone}
              onChange={handleChange}
              placeholder="e.g. +91 00000 00000"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
            {fieldErrors.phone && (
              <p className="text-xs font-semibold text-brown mt-1">{fieldErrors.phone}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1">WhatsApp Number</label>
            <input
              type="text"
              name="whatsapp_number"
              inputMode="numeric"
              value={formData.whatsapp_number}
              onChange={handleChange}
              placeholder="e.g. 910000000000"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
            <p className="text-[11px] text-ink-muted mt-1">
              Use country code without &quot;+&quot; for click-to-chat (e.g. <code>910000000000</code>).
            </p>
            {fieldErrors.whatsapp_number && (
              <p className="text-xs font-semibold text-brown mt-1">{fieldErrors.whatsapp_number}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Email</label>
            <input
              type="email"
              name="email"
              inputMode="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="optional@example.com"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
            {fieldErrors.email && (
              <p className="text-xs font-semibold text-brown mt-1">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Opening Hours</label>
            <input
              type="text"
              name="opening_hours"
              value={formData.opening_hours}
              onChange={handleChange}
              placeholder="e.g. Mon – Sun, 10:30 AM – 8:30 PM"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-ink mb-1">Showroom Address</label>
          <textarea
            name="address"
            rows={2}
            value={formData.address}
            onChange={handleChange}
            placeholder="Full boutique street address"
            className="w-full px-3.5 py-2.5 rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Google Maps Link</label>
            <input
              type="url"
              name="maps_url"
              inputMode="url"
              value={formData.maps_url}
              onChange={handleChange}
              placeholder="https://maps.google.com/?q=..."
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
            {fieldErrors.maps_url && (
              <p className="text-xs font-semibold text-brown mt-1">{fieldErrors.maps_url}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Instagram Link</label>
            <input
              type="url"
              name="instagram_url"
              inputMode="url"
              value={formData.instagram_url}
              onChange={handleChange}
              placeholder="https://instagram.com/yourhandle"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
            {fieldErrors.instagram_url && (
              <p className="text-xs font-semibold text-brown mt-1">{fieldErrors.instagram_url}</p>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-beige space-y-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">About Us Copy</label>
            <textarea
              name="about_text"
              rows={3}
              value={formData.about_text}
              onChange={handleChange}
              placeholder={`Story and craftsmanship overview for ${SHOP_CONFIG.name}...`}
              className="w-full px-3.5 py-2.5 rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">
                Hero Fallback Headline
              </label>
              <input
                type="text"
                name="hero_fallback_headline"
                value={formData.hero_fallback_headline}
                onChange={handleChange}
                placeholder="Shown when no active hero banners are scheduled"
                className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">
                Hero Fallback Subtext
              </label>
              <input
                type="text"
                name="hero_fallback_subtext"
                value={formData.hero_fallback_subtext}
                onChange={handleChange}
                placeholder="Supporting tagline below fallback headline"
                className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
              />
            </div>
          </div>

          {/* Show prices on website switch */}
          <div className="p-4 rounded-xl border border-beige bg-cream/70 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-ink">Show prices on the website</div>
              <p className="text-xs text-ink-muted">
                When turned on, customers see Buy and Rent prices publicly; deposits remain private.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={formData.show_prices_publicly}
              aria-label="Show prices on the website"
              onClick={() => {
                setIsDirty(true)
                setFormData((prev) => ({
                  ...prev,
                  show_prices_publicly: !prev.show_prices_publicly,
                }))
              }}
              className="min-w-[48px] min-h-[44px] inline-flex items-center justify-center flex-shrink-0 cursor-pointer"
            >
              <span
                className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${
                  formData.show_prices_publicly
                    ? 'bg-brown border-brown'
                    : 'bg-beige border-beige'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    formData.show_prices_publicly ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        {/* Payment QR Settings */}
        <div className="bg-surface rounded-xl border border-beige p-5 sm:p-7 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-beige pb-3">
            <QrCode className="w-4 h-4 text-brown" />
            <div>
              <h2 className="font-display text-xl font-bold text-ink">
                Online UPI QR Payment Settings
              </h2>
              <p className="text-xs text-ink-muted">
                Upload your showroom UPI QR code for the Buy Now checkout modal.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
            <div className="sm:col-span-5">
              <div className="aspect-square max-w-[220px] rounded-xl border border-beige bg-cream flex items-center justify-center overflow-hidden p-2">
                {formData.payment_qr_url ? (
                  <img
                    src={photoUrl(formData.payment_qr_url)}
                    alt="Configured Payment QR Code"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center text-xs text-ink-muted px-3 space-y-1.5">
                    <QrCode className="w-8 h-8 mx-auto text-ink-muted/50" />
                    <p>No QR code uploaded. Online Buy Now checkout will show showroom contact instead.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="sm:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-cream hover:bg-brown text-brown hover:text-white border border-tan text-sm font-semibold transition-colors cursor-pointer">
                  {uploadingQr ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>
                    {uploadingQr
                      ? `Uploading...${typeof qrProgress === 'number' ? ` (${qrProgress}%)` : ''}`
                      : formData.payment_qr_url
                        ? 'Replace QR Code'
                        : 'Upload QR Code'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingQr}
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (!file) return
                      setUploadingQr(true)
                      setQrProgress(null)
                      try {
                        await api.validatePhotoContent(file)
                        const res = await api.uploadPiecePhoto(file, {
                          returnDetails: true,
                          onProgress: (pct) => setQrProgress(pct),
                        })
                        if (sessionQrFileId) {
                          api.cleanupUploadedPhoto(sessionQrFileId)
                        }
                        setSessionQrFileId(res?.fileId || null)
                        setIsDirty(true)
                        setFormData((prev) => ({
                          ...prev,
                          payment_qr_url: res?.url || '',
                          payment_qr_key: res?.url || '',
                        }))
                        toast.success('QR code uploaded. Click "Save Site Settings" to publish.')
                      } catch (err) {
                        toast.error(formatErrorMessage(err, 'Failed to upload QR code image.'))
                      } finally {
                        setUploadingQr(false)
                        setQrProgress(null)
                      }
                    }}
                  />
                </label>

                {formData.payment_qr_url && (
                  <button
                    type="button"
                    onClick={() => {
                      if (sessionQrFileId) {
                        api.cleanupUploadedPhoto(sessionQrFileId)
                        setSessionQrFileId(null)
                      }
                      setIsDirty(true)
                      setFormData((prev) => ({
                        ...prev,
                        payment_qr_url: '',
                        payment_qr_key: '',
                      }))
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-cream hover:bg-beige/40 hover:text-brown hover:border-brown/40 text-sm font-medium text-ink-muted transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" /> Remove QR
                  </button>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  Payment Instructions
                </label>
                <textarea
                  name="payment_instructions"
                  rows={3}
                  value={formData.payment_instructions}
                  onChange={handleChange}
                  placeholder="Scan the QR code with any UPI app, pay the exact amount, and enter your UPI Transaction / Reference ID below."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-beige text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-beige flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white font-semibold text-sm shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Site Settings'}
          </button>
        </div>
      </form>
    </div>
  )
}
