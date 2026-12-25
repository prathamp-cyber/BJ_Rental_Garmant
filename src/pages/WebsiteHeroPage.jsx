import React, { useEffect, useState, useCallback, useRef } from 'react'
import {
  Plus,
  ArrowUp,
  ArrowDown,
  Edit3,
  Trash2,
  Upload,
  Loader2,
  RefreshCw,
  AlertCircle,
  Images,
  Eye,
  X,
} from 'lucide-react'
import { api, photoUrl } from '../lib/api'
import { formatDateIST } from '../lib/dates'
import { clearPublicApiCache } from '../lib/publicApi'
import { useFocusAndSyncRefresh } from '../lib/sync'
import ImageUploadHint from '../components/admin/ImageUploadHint'
import { SHOP_CONFIG } from '../config/shop'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useToast } from '../lib/ToastContext'
import { CardListSkeleton } from '../components/ui/Skeleton'

const LINK_TYPE_OPTIONS = [
  { value: 'none', label: 'No button link' },
  { value: 'category', label: 'Category collection' },
  { value: 'piece', label: 'Specific garment piece' },
  { value: 'new_arrivals', label: 'New arrivals' },
  { value: 'url', label: 'Custom URL' },
]

function toLocalDateTimeInput(isoValue) {
  if (!isoValue) return ''
  const dt = new Date(isoValue)
  if (Number.isNaN(dt.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(
    dt.getHours()
  )}:${pad(dt.getMinutes())}`
}

function toIsoOffsetOrNull(localDateTimeStr) {
  if (!localDateTimeStr || !localDateTimeStr.trim()) return null
  const dt = new Date(localDateTimeStr)
  if (Number.isNaN(dt.getTime())) return null
  return dt.toISOString()
}

const EMPTY_FORM = {
  placement: 'homepage',
  image_url: '',
  image_key: '',
  mobile_image_url: '',
  mobile_image_key: '',
  headline: '',
  subheadline: '',
  cta_label: '',
  link_type: 'none',
  link_value: '',
  is_active: true,
  starts_at: '',
  ends_at: '',
}

export default function WebsiteHeroPage() {
  const toast = useToast()
  const [slides, setSlides] = useState([])
  const [categories, setCategories] = useState([])
  const [pieceOptions, setPieceOptions] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [editingId, setEditingId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formData, setFormData] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState(null)
  const [saving, setSaving] = useState(false)

  const [uploadingDesktop, setUploadingDesktop] = useState(false)
  const [uploadingMobile, setUploadingMobile] = useState(false)
  const [desktopProgress, setDesktopProgress] = useState(null)
  const [mobileProgress, setMobileProgress] = useState(null)
  const [desktopMeta, setDesktopMeta] = useState(null)
  const [mobileMeta, setMobileMeta] = useState(null)
  const [sessionFileIds, setSessionFileIds] = useState({ desktop: null, mobile: null })
  const [placementFilter, setPlacementFilter] = useState('ALL')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [actionBusyId, setActionBusyId] = useState(null)
  const activeControllerRef = useRef(null)
  const uploadControllersRef = useRef({ desktop: null, mobile: null })
  const savingRef = useRef(false)
  const actionBusyRef = useRef(false)

  const loadData = useCallback(async ({ silent = false } = {}) => {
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
      const [slidesData, catsRes, piecesRes] = await Promise.all([
        api.getHeroSlides({ signal: controller.signal }),
        api.getCategoriesList({ signal: controller.signal }).catch(() => []),
        api.getPaginatedPieces({ page: 1, pageSize: 100, signal: controller.signal }).catch(() => ({ pieces: [] })),
      ])
      if (activeControllerRef.current !== controller) return
      setSlides(slidesData)
      setCategories(catsRes)
      setPieceOptions(piecesRes.pieces || [])
    } catch (err) {
      if (isAbortError(err) || activeControllerRef.current !== controller) return
      setLoadError(formatErrorMessage(err, 'Failed to load hero banners.'))
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    loadData()
    const uploadCtrls = uploadControllersRef.current
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort()
      }
      uploadCtrls.desktop?.abort()
      uploadCtrls.mobile?.abort()
    }
  }, [loadData])

  useFocusAndSyncRefresh(
    () => loadData({ silent: true }),
    { pause: formOpen || Boolean(confirmDeleteId) || Boolean(actionBusyId) || saving }
  )

  const openCreateForm = () => {
    setEditingId(null)
    setFormData({
      ...EMPTY_FORM,
      placement: placementFilter !== 'ALL' ? placementFilter : 'homepage',
    })
    setFormError(null)
    setFormOpen(true)
  }

  const openEditForm = (slide) => {
    setEditingId(slide.id)
    setFormData({
      placement: slide.placement || 'homepage',
      image_url: slide.image_url || slide.image_key || '',
      image_key: slide.image_key || '',
      mobile_image_url: slide.mobile_image_url || slide.mobile_image_key || '',
      mobile_image_key: slide.mobile_image_key || '',
      headline: slide.headline || '',
      subheadline: slide.subheadline || '',
      cta_label: slide.cta_label || '',
      link_type: slide.link_type || 'none',
      link_value: slide.link_value || '',
      is_active: Boolean(slide.is_active),
      starts_at: toLocalDateTimeInput(slide.starts_at),
      ends_at: toLocalDateTimeInput(slide.ends_at),
    })
    setFormError(null)
    setFormOpen(true)
  }

  const handleImageUpload = async (e, target) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (target === 'desktop' && uploadingDesktop) return
    if (target === 'mobile' && uploadingMobile) return

    uploadControllersRef.current[target]?.abort()
    const controller = new AbortController()
    uploadControllersRef.current[target] = controller

    setFormError(null)
    if (target === 'desktop') setDesktopProgress(null)
    else setMobileProgress(null)

    try {
      const meta = await api.validatePhotoForPlacement(
        file,
        target === 'desktop' ? 'hero_desktop' : 'hero_mobile'
      )
      if (target === 'desktop') setDesktopMeta(meta)
      else setMobileMeta(meta)
      if (meta.warning) {
        toast.info(meta.warning)
      }
      if (target === 'desktop') setUploadingDesktop(true)
      else setUploadingMobile(true)

      const result = await api.uploadPiecePhoto(file, {
        signal: controller.signal,
        returnDetails: true,
        onProgress: (pct) => {
          if (target === 'desktop') setDesktopProgress(pct)
          else setMobileProgress(pct)
        },
      })
      if (uploadControllersRef.current[target] !== controller) return
      const uploadedUrl = typeof result === 'string' ? result : result?.url
      const uploadedFileId = typeof result === 'object' ? result?.fileId || null : null

      setSessionFileIds((prev) => {
        if (prev[target]) api.cleanupUploadedPhoto(prev[target])
        return { ...prev, [target]: uploadedFileId }
      })

      if (target === 'desktop') {
        setFormData((prev) => ({ ...prev, image_url: uploadedUrl, image_key: '' }))
      } else {
        setFormData((prev) => ({ ...prev, mobile_image_url: uploadedUrl, mobile_image_key: '' }))
      }
      toast.success('Image uploaded successfully.')
    } catch (err) {
      if (isAbortError(err)) return
      const rawErr = formatErrorMessage(err, 'Image upload failed. Please try again.')
      const msg = /imagekit/i.test(rawErr) ? 'Image upload failed. Please try again.' : rawErr
      setFormError(msg)
      toast.error(msg)
    } finally {
      if (uploadControllersRef.current[target] === controller) {
        uploadControllersRef.current[target] = null
        if (target === 'desktop') {
          setUploadingDesktop(false)
          setDesktopProgress(null)
        } else {
          setUploadingMobile(false)
          setMobileProgress(null)
        }
      }
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (savingRef.current || uploadingDesktop || uploadingMobile) return
    setFormError(null)

    if (!formData.image_url && !formData.image_key) {
      setFormError('Desktop banner image is required.')
      return
    }
    if (!formData.headline.trim()) {
      setFormError('Headline is required.')
      return
    }
    if (
      (formData.link_type === 'category' ||
        formData.link_type === 'piece' ||
        formData.link_type === 'url') &&
      !formData.link_value.trim()
    ) {
      setFormError('Please select or enter a link destination.')
      return
    }
    const startsIso = toIsoOffsetOrNull(formData.starts_at)
    const endsIso = toIsoOffsetOrNull(formData.ends_at)
    if (startsIso && endsIso && new Date(endsIso) < new Date(startsIso)) {
      setFormError('End date cannot be earlier than start date.')
      return
    }

    const payload = {
      placement: formData.placement || 'homepage',
      ...(formData.image_key
        ? { image_key: formData.image_key }
        : { image_url: formData.image_url }),
      mobile_image_url: formData.mobile_image_url ? formData.mobile_image_url : null,
      headline: formData.headline.trim(),
      subheadline: formData.subheadline.trim() || null,
      cta_label: formData.cta_label.trim() || null,
      link_type: formData.link_type,
      link_value:
        formData.link_type === 'none' || formData.link_type === 'new_arrivals'
          ? null
          : formData.link_value.trim(),
      is_active: Boolean(formData.is_active),
      starts_at: startsIso,
      ends_at: endsIso,
    }

    savingRef.current = true
    setSaving(true)
    try {
      if (editingId) {
        await api.updateHeroSlide(editingId, payload)
        toast.success('Hero banner updated.')
      } else {
        await api.createHeroSlide(payload)
        toast.success('Hero banner created.')
      }
      setFormOpen(false)
      setEditingId(null)
      clearPublicApiCache()
      await loadData()
    } catch (err) {
      setFormError(formatErrorMessage(err, 'Failed to save hero banner.'))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const handleToggleActive = async (slide) => {
    if (actionBusyRef.current) return
    actionBusyRef.current = true
    setActionBusyId(slide.id)
    try {
      const updated = await api.updateHeroSlide(slide.id, { is_active: !slide.is_active })
      setSlides((prev) => prev.map((s) => (s.id === slide.id ? updated : s)))
      clearPublicApiCache()
      toast.success(updated.is_active ? 'Hero banner activated.' : 'Hero banner hidden.')
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to update banner status.'))
    } finally {
      actionBusyRef.current = false
      setActionBusyId(null)
    }
  }

  const handleMove = async (filteredIndex, direction) => {
    if (actionBusyRef.current) return
    const visibleList =
      placementFilter === 'ALL'
        ? slides
        : slides.filter((s) => (s.placement || 'homepage') === placementFilter)
    const target = filteredIndex + direction
    if (target < 0 || target >= visibleList.length) return

    const reorderedSubset = [...visibleList]
    const [moved] = reorderedSubset.splice(filteredIndex, 1)
    reorderedSubset.splice(target, 0, moved)

    let subsetPtr = 0
    const subsetIds = new Set(visibleList.map((s) => s.id))
    const nextOrder = slides.map((s) => (subsetIds.has(s.id) ? reorderedSubset[subsetPtr++] : s))

    actionBusyRef.current = true
    setActionBusyId(moved.id)
    try {
      const ordered = await api.reorderHeroSlides(nextOrder.map((s) => s.id))
      setSlides(ordered)
      clearPublicApiCache()
      toast.success('Hero banner order updated.')
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to reorder hero banners.'))
    } finally {
      actionBusyRef.current = false
      setActionBusyId(null)
    }
  }

  const handleDelete = async (id) => {
    if (actionBusyRef.current) return
    actionBusyRef.current = true
    setActionBusyId(id)
    try {
      await api.deleteHeroSlide(id)
      setConfirmDeleteId(null)
      clearPublicApiCache()
      toast.success('Hero banner deleted.')
      setSlides((prev) => prev.filter((s) => s.id !== id))
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to delete hero banner.'))
    } finally {
      actionBusyRef.current = false
      setActionBusyId(null)
    }
  }

  const MAX_HERO_BANNERS = 5
  const placementOptions = [
    { value: 'homepage', label: 'Homepage (/)' },
    { value: 'collections', label: 'Collections (/collections)' },
    { value: 'new_arrivals', label: 'New Arrivals (/new-arrivals)' },
    { value: 'about', label: 'About Us (/about)' },
    { value: 'reviews', label: 'Reviews (/reviews)' },
    { value: 'contact', label: 'Contact (/contact)' },
    ...categories.map((cat) => ({
      value: `category:${cat.slug}`,
      label: `Category: ${cat.name} (/collections/${cat.slug})`,
    })),
  ]
  const getPlacementLabel = (placementVal) => {
    const found = placementOptions.find((o) => o.value === placementVal)
    if (found) return found.label
    if (String(placementVal || '').startsWith('category:')) {
      return `Category: ${String(placementVal).slice('category:'.length)}`
    }
    return 'Homepage (/)'
  }

  const activeFilterCount =
    placementFilter === 'ALL'
      ? slides.length
      : slides.filter((s) => (s.placement || 'homepage') === placementFilter).length
  const selectedPlacementCount = slides.filter(
    (s) => (s.placement || 'homepage') === (formData.placement || 'homepage')
  ).length
  const limitReached =
    placementFilter !== 'ALL' && activeFilterCount >= MAX_HERO_BANNERS
  const filteredSlides =
    placementFilter === 'ALL'
      ? slides
      : slides.filter((s) => (s.placement || 'homepage') === placementFilter)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink tracking-tight">Hero Banners</h1>
          <p className="text-sm text-ink-muted">
            Manage homepage hero carousel slides, schedules, and call-to-action links.
          </p>
        </div>
        {!formOpen && (
          <button
            type="button"
            onClick={() => {
              if (limitReached) {
                toast.error('Maximum 5 banners reached. Remove an existing banner to add another.')
                return
              }
              openCreateForm()
            }}
            disabled={limitReached}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown hover:bg-brown-mid text-white font-semibold text-sm rounded-xl shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Hero Banner
          </button>
        )}
      </div>

      {limitReached && !formOpen && (
        <div
          role="status"
          className="bg-beige/60 border border-tan text-ink px-4 py-3 rounded-xl flex items-center gap-2.5 text-sm font-medium"
        >
          <AlertCircle className="w-4 h-4 text-ink flex-shrink-0" />
          <span>Maximum 5 banners reached. Remove an existing banner to add another.</span>
        </div>
      )}

      {loadError && (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span className="flex-1">{loadError}</span>
          <button
            type="button"
            onClick={loadData}
            className="px-3.5 py-2 min-h-[44px] bg-surface border border-beige hover:bg-cream rounded-lg text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Create / Edit Slide Form + Live Preview */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-surface rounded-xl border border-beige p-5 sm:p-7 shadow-sm space-y-6"
        >
          <div className="flex items-center justify-between border-b border-beige pb-4">
            <h2 className="font-display text-2xl font-bold text-ink">
              {editingId ? 'Edit Hero Banner' : 'Create Hero Banner'}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brown hover:bg-beige/40 cursor-pointer"
              aria-label="Close form"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {formError && (
            <div className="bg-beige/40 border border-brown/40 text-ink p-3.5 rounded-xl flex items-center gap-2.5 text-sm font-medium">
              <AlertCircle className="w-4 h-4 text-brown flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Inputs */}
            <div className="lg:col-span-7 space-y-4">
              {/* Image Uploads */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    Desktop Banner Image <span className="text-brown">*</span>
                  </label>
                  {formData.image_url ? (
                    <div className="relative aspect-[16/9] rounded-xl overflow-hidden border border-beige bg-brown">
                      <img
                        src={photoUrl(formData.image_url, 800)}
                        alt="Desktop banner"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (sessionFileIds.desktop) {
                            api.cleanupUploadedPhoto(sessionFileIds.desktop)
                            setSessionFileIds((p) => ({ ...p, desktop: null }))
                          }
                          setFormData((prev) => ({ ...prev, image_url: '', image_key: '' }))
                        }}
                        className="absolute top-2 right-2 w-11 h-11 flex items-center justify-center bg-brown text-white rounded-full shadow cursor-pointer"
                        aria-label="Remove desktop image"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-beige rounded-xl p-5 text-center hover:border-brown bg-cream cursor-pointer min-h-[120px]">
                      {uploadingDesktop ? (
                        <Loader2 className="w-6 h-6 animate-spin text-brown mb-1" />
                      ) : (
                        <Upload className="w-6 h-6 text-ink-muted mb-1" />
                      )}
                      <span className="text-xs font-semibold text-brown">
                        {uploadingDesktop
                          ? `Uploading image...${typeof desktopProgress === 'number' ? ` (${desktopProgress}%)` : ''}`
                          : 'Upload Desktop Image'}
                      </span>
                      <span className="text-[11px] text-ink-muted mt-0.5">1920 × 900 px recommended · ≤25MB</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleImageUpload(e, 'desktop')}
                        disabled={uploadingDesktop}
                        className="sr-only"
                      />
                    </label>
                  )}
                  <ImageUploadHint placement="hero_desktop" meta={desktopMeta} />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-ink mb-1.5">
                    Mobile Image (Optional)
                  </label>
                  {formData.mobile_image_url ? (
                    <div className="relative aspect-[16/9] rounded-xl overflow-hidden border border-beige bg-brown">
                      <img
                        src={photoUrl(formData.mobile_image_url, 600)}
                        alt="Mobile banner"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (sessionFileIds.mobile) {
                            api.cleanupUploadedPhoto(sessionFileIds.mobile)
                            setSessionFileIds((p) => ({ ...p, mobile: null }))
                          }
                          setFormData((prev) => ({
                            ...prev,
                            mobile_image_url: '',
                            mobile_image_key: '',
                          }))
                        }}
                        className="absolute top-2 right-2 w-11 h-11 flex items-center justify-center bg-brown text-white rounded-full shadow cursor-pointer"
                        aria-label="Remove mobile image"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-beige rounded-xl p-5 text-center hover:border-brown bg-cream cursor-pointer min-h-[120px]">
                      {uploadingMobile ? (
                        <Loader2 className="w-6 h-6 animate-spin text-brown mb-1" />
                      ) : (
                        <Upload className="w-6 h-6 text-ink-muted mb-1" />
                      )}
                      <span className="text-xs font-semibold text-brown">
                        {uploadingMobile
                          ? `Uploading image...${typeof mobileProgress === 'number' ? ` (${mobileProgress}%)` : ''}`
                          : 'Upload Mobile Crop'}
                      </span>
                      <span className="text-[11px] text-ink-muted mt-0.5">1080 × 1440 px · 3:4 portrait</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleImageUpload(e, 'mobile')}
                        disabled={uploadingMobile}
                        className="sr-only"
                      />
                    </label>
                  )}
                  <ImageUploadHint placement="hero_mobile" meta={mobileMeta} />
                </div>
              </div>

              {/* Page Placement */}
              <div>
                <label className="block text-sm font-semibold text-ink mb-1">Page Assignment</label>
                <select
                  value={formData.placement || 'homepage'}
                  onChange={(e) => setFormData((p) => ({ ...p, placement: e.target.value }))}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink bg-surface focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                >
                  {placementOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {formData.placement !== 'homepage' && (
                  <p className="text-xs text-ink-muted mt-1">
                    Displayed full-width at the top of this page with the transparent navbar overlay. ({selectedPlacementCount}/{MAX_HERO_BANNERS} used)
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  {formData.placement !== 'homepage' ? 'Banner Title / Alt Label' : 'Headline'}{' '}
                  <span className="text-brown">*</span>
                </label>
                <input
                  type="text"
                  value={formData.headline}
                  onChange={(e) => setFormData((p) => ({ ...p, headline: e.target.value }))}
                  placeholder="e.g. Bridal & Reception Collection 2026"
                  maxLength={200}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink mb-1">Sub-headline</label>
                <input
                  type="text"
                  value={formData.subheadline}
                  onChange={(e) => setFormData((p) => ({ ...p, subheadline: e.target.value }))}
                  placeholder="e.g. Handcrafted cholis, gowns & Indo-Western sarees"
                  maxLength={400}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                />
              </div>

              {/* CTA & Link Target */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">CTA Button Label</label>
                  <input
                    type="text"
                    value={formData.cta_label}
                    onChange={(e) => setFormData((p) => ({ ...p, cta_label: e.target.value }))}
                    placeholder="e.g. Explore Collection"
                    maxLength={80}
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">Link Target</label>
                  <select
                    value={formData.link_type}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        link_type: e.target.value,
                        link_value: '',
                      }))
                    }
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm bg-surface text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  >
                    {LINK_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formData.link_type === 'category' && (
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    Select Category
                  </label>
                  <select
                    value={formData.link_value}
                    onChange={(e) => setFormData((p) => ({ ...p, link_value: e.target.value }))}
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm bg-surface text-ink"
                  >
                    <option value="">-- Choose Category --</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.slug || cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {formData.link_type === 'piece' && (
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    Select Garment Piece
                  </label>
                  <select
                    value={formData.link_value}
                    onChange={(e) => setFormData((p) => ({ ...p, link_value: e.target.value }))}
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm bg-surface text-ink"
                  >
                    <option value="">-- Choose Garment --</option>
                    {pieceOptions.map((pc) => (
                      <option key={pc.id} value={pc.slug || pc.id}>
                        {pc.name} ({pc.category}) {pc.is_published ? '' : '— Draft'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {formData.link_type === 'url' && (
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">Custom URL</label>
                  <input
                    type="text"
                    value={formData.link_value}
                    onChange={(e) => setFormData((p) => ({ ...p, link_value: e.target.value }))}
                    placeholder="/catalogue?listingType=sale or https://..."
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink"
                  />
                </div>
              )}

              {/* Schedule Window & Active Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    Start Date (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.starts_at}
                    onChange={(e) => setFormData((p) => ({ ...p, starts_at: e.target.value }))}
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    End Date (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.ends_at}
                    onChange={(e) => setFormData((p) => ({ ...p, ends_at: e.target.value }))}
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-3 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formData.is_active}
                  onChange={(e) => setFormData((p) => ({ ...p, is_active: e.target.checked }))}
                  className="w-5 h-5 accent-brown rounded cursor-pointer"
                />
                <span className="text-sm font-semibold text-ink">
                  Banner Active (shown during schedule window)
                </span>
              </label>
            </div>

            {/* Live Banner Preview */}
            <div className="lg:col-span-5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brown-mid">
                <Eye className="w-4 h-4" />
              <span>
                {formData.placement !== 'homepage'
                  ? `Live Preview (${getPlacementLabel(formData.placement)})`
                  : 'Live Hero Slide Preview'}
              </span>
            </div>
            {formData.placement !== 'homepage' ? (
              <div className="relative rounded-2xl overflow-hidden border border-beige bg-brown shadow-md">
                <div className="absolute top-0 inset-x-0 z-10 px-4 py-2 bg-gradient-to-b from-black/55 to-transparent flex items-center justify-between text-[11px] font-semibold text-white/90">
                  <span>{SHOP_CONFIG.name}</span>
                  <span>Transparent Navbar Area</span>
                </div>
                {formData.image_url ? (
                  <img
                    src={photoUrl(formData.image_url, 1200)}
                    alt={formData.headline.trim() || 'Page campaign banner preview'}
                    className="w-full h-auto block"
                  />
                ) : (
                  <div className="aspect-[16/6] flex items-center justify-center text-xs text-cream/75">
                    Upload a desktop banner image to preview
                  </div>
                )}
              </div>
            ) : (
                <div className="relative aspect-[16/10] w-full rounded-2xl overflow-hidden border border-beige bg-brown shadow-md flex items-end">
                  {formData.image_url && (
                    <img
                      src={photoUrl(formData.image_url, 900)}
                      alt="Hero slide preview"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  {/* Gradient contrast overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#2B1D14] via-[#4A2E1F]/70 to-[#2B1D14]/20" />
                  <div className="relative z-10 p-5 sm:p-6 space-y-2 text-cream max-w-md">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-[0.2em] text-beige">
                      {SHOP_CONFIG.name} Showcase
                    </span>
                    <h3 className="font-display text-2xl sm:text-3xl font-bold leading-tight text-white">
                      {formData.headline.trim() || 'Your Hero Headline'}
                    </h3>
                    {formData.subheadline.trim() && (
                      <p className="text-xs sm:text-sm text-cream/90 line-clamp-2">
                        {formData.subheadline.trim()}
                      </p>
                    )}
                    {formData.cta_label.trim() && (
                      <span className="inline-flex items-center mt-2 px-4 py-1.5 rounded-lg bg-beige text-ink text-xs font-bold shadow">
                        {formData.cta_label.trim()} &rarr;
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-beige flex flex-col-reverse sm:flex-row justify-end gap-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-xl border border-beige text-sm font-semibold text-ink hover:bg-beige/40 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingDesktop || uploadingMobile}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white font-semibold text-sm disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingId ? 'Save Changes' : 'Create Banner'}
            </button>
          </div>
        </form>
      )}

      {/* Page Filter */}
      {!loading && slides.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPlacementFilter('ALL')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              placementFilter === 'ALL'
                ? 'bg-brown text-white border-brown'
                : 'bg-surface text-ink-muted border-beige hover:border-brown hover:text-brown'
            }`}
          >
            All Pages ({slides.length})
          </button>
          {placementOptions.map((opt) => {
            const count = slides.filter((s) => (s.placement || 'homepage') === opt.value).length
            if (count === 0 && placementFilter !== opt.value) return null
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPlacementFilter(opt.value)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  placementFilter === opt.value
                    ? 'bg-brown text-white border-brown'
                    : 'bg-surface text-ink-muted border-beige hover:border-brown hover:text-brown'
                }`}
              >
                {opt.label} ({count})
              </button>
            )
          })}
        </div>
      )}

      {/* Existing Slides List */}
      {loading ? (
        <CardListSkeleton count={3} heightClass="h-32" />
      ) : filteredSlides.length === 0 ? (
        <div className="bg-surface rounded-xl border border-beige p-10 text-center max-w-lg mx-auto">
          <div className="w-12 h-12 rounded-full bg-cream text-brown flex items-center justify-center mx-auto mb-3">
            <Images className="w-6 h-6" />
          </div>
          <h3 className="font-display text-xl font-bold text-ink">No hero banners yet</h3>
          <p className="text-sm text-ink-muted mt-1 mb-5">
            Create your first homepage banner or the website will show your fallback hero message from Site Settings.
          </p>
          {!formOpen && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown hover:bg-brown-mid text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add First Hero Banner
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSlides.map((slide, idx) => (
            <div
              key={slide.id}
              style={{ '--stagger-idx': idx }}
              className="admin-list-item admin-card-lift bg-surface rounded-xl border border-beige p-4 shadow-sm flex flex-col md:flex-row md:items-center gap-4"
            >
              <div className="relative w-full md:w-48 aspect-[16/9] rounded-lg overflow-hidden border border-beige bg-brown flex-shrink-0">
                {slide.image_url && (
                  <img
                    src={photoUrl(slide.image_url, 480)}
                    alt={slide.headline}
                    className="w-full h-full object-cover"
                  />
                )}
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-ink/80 text-white text-[10px] font-bold">
                  #{idx + 1}
                </span>
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-xl font-bold text-ink truncate">
                    {slide.headline}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      (slide.placement || 'homepage') !== 'homepage'
                        ? 'bg-cream text-brown border-tan'
                        : 'bg-beige text-ink border-tan/50'
                    }`}
                  >
                    {getPlacementLabel(slide.placement || 'homepage')}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                      slide.is_active
                        ? 'bg-cream text-brown border-tan'
                        : 'bg-beige/40 text-ink-muted border-beige'
                    }`}
                  >
                    {slide.is_active ? 'Active' : 'Paused'}
                  </span>
                </div>
                {slide.subheadline && (
                  <p className="text-sm text-ink-muted line-clamp-1">{slide.subheadline}</p>
                )}
                <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                  <span>
                    Link: <strong className="text-ink">{slide.link_type}</strong>
                    {slide.link_value ? ` (${slide.link_value})` : ''}
                  </span>
                  {(slide.starts_at || slide.ends_at) && (
                    <span>
                      Schedule:{' '}
                      {slide.starts_at ? formatDateIST(slide.starts_at) : 'Now'} &rarr;{' '}
                      {slide.ends_at ? formatDateIST(slide.ends_at) : 'Always'}
                    </span>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => handleMove(idx, -1)}
                  disabled={idx === 0 || actionBusyId === slide.id}
                  className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-beige hover:bg-beige/40 disabled:opacity-40 cursor-pointer flex items-center justify-center"
                  title="Move up"
                  aria-label="Move slide up"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMove(idx, 1)}
                  disabled={idx === filteredSlides.length - 1 || actionBusyId === slide.id}
                  className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-beige hover:bg-beige/40 disabled:opacity-40 cursor-pointer flex items-center justify-center"
                  title="Move down"
                  aria-label="Move slide down"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(slide)}
                  disabled={actionBusyId === slide.id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-lg border border-beige text-xs font-semibold hover:bg-beige/40 disabled:opacity-50 cursor-pointer"
                >
                  {actionBusyId === slide.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {slide.is_active ? 'Pause' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => openEditForm(slide)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-lg border border-beige text-xs font-semibold text-ink hover:border-brown hover:text-brown cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>
                {confirmDeleteId === slide.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDelete(slide.id)}
                      disabled={actionBusyId === slide.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-lg bg-brown hover:bg-brown-mid text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {actionBusyId === slide.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {actionBusyId === slide.id ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-3 py-2 min-h-[44px] rounded-lg border border-beige text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(slide.id)}
                    className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-brown/35 bg-beige/40 text-brown hover:bg-beige/60 cursor-pointer flex items-center justify-center"
                    aria-label="Delete slide"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
