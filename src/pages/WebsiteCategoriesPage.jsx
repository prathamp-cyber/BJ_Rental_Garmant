import React, { useEffect, useState, useCallback, useRef } from 'react'
import {
  Plus,
  ArrowUp,
  ArrowDown,
  Edit3,
  Upload,
  Loader2,
  RefreshCw,
  AlertCircle,
  Eye,
  EyeOff,
  X,
  Trash2,
} from 'lucide-react'
import { api, photoUrl } from '../lib/api'
import { clearPublicApiCache } from '../lib/publicApi'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import CategoryTileIcon from '../components/public/CategoryTileIcon'
import { resolveCategoryCoverUrl, resolveCategoryObjectPosition } from '../lib/categoryImages'
import ImageUploadHint from '../components/admin/ImageUploadHint'
import { CardListSkeleton } from '../components/ui/Skeleton'

function slugifyCategoryName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
}

const EMPTY_FORM = {
  name: '',
  slug: '',
  image_url: '',
  image_key: '',
  sort_order: '0',
  is_active: true,
}

export default function WebsiteCategoriesPage() {
  const toast = useToast()
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [editingId, setEditingId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formData, setFormData] = useState(EMPTY_FORM)
  const [slugTouched, setSlugTouched] = useState(false)
  const [formError, setFormError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(null)
  const [imageMeta, setImageMeta] = useState(null)
  const [sessionUploadedFileId, setSessionUploadedFileId] = useState(null)
  const [actionBusyId, setActionBusyId] = useState(null)

  const activeControllerRef = useRef(null)
  const uploadControllerRef = useRef(null)
  const savingRef = useRef(false)
  const actionBusyRef = useRef(false)

  const loadCategories = useCallback(async ({ silent = false } = {}) => {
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
      const list = await api.getCategoriesList({ signal: controller.signal })
      if (activeControllerRef.current !== controller) return
      setCategories(list)
    } catch (err) {
      if (isAbortError(err) || activeControllerRef.current !== controller) return
      setLoadError(formatErrorMessage(err, 'Failed to load categories.'))
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    loadCategories()
    return () => {
      activeControllerRef.current?.abort()
      uploadControllerRef.current?.abort()
    }
  }, [loadCategories])

  useFocusAndSyncRefresh(
    () => loadCategories({ silent: true }),
    { pause: formOpen || Boolean(actionBusyId) || saving || uploadingImage }
  )

  const openCreateForm = () => {
    const nextOrder =
      categories.reduce((max, c) => Math.max(max, Number(c.sort_order || 0)), 0) + 1
    setEditingId(null)
    setFormData({
      ...EMPTY_FORM,
      sort_order: String(nextOrder),
    })
    setSlugTouched(false)
    setFormError(null)
    setFormOpen(true)
  }

  const openEditForm = (cat) => {
    setEditingId(cat.id)
    setFormData({
      name: cat.name || '',
      slug: cat.slug || '',
      image_url: cat.image_url || cat.image_key || '',
      image_key: cat.image_key || '',
      sort_order: String(cat.sort_order ?? 0),
      is_active: cat.is_active !== false,
    })
    setSlugTouched(true)
    setFormError(null)
    setFormOpen(true)
  }

  const closeForm = () => {
    uploadControllerRef.current?.abort()
    setUploadingImage(false)
    setFormOpen(false)
    setEditingId(null)
    setFormError(null)
  }

  const handleNameChange = (e) => {
    const nextName = e.target.value
    setFormData((prev) => ({
      ...prev,
      name: nextName,
      slug: slugTouched ? prev.slug : slugifyCategoryName(nextName),
    }))
  }

  const handleSlugChange = (e) => {
    setSlugTouched(true)
    setFormData((prev) => ({ ...prev, slug: e.target.value }))
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || uploadingImage) return

    uploadControllerRef.current?.abort()
    const controller = new AbortController()
    uploadControllerRef.current = controller
    setFormError(null)
    setUploadProgress(null)

    try {
      const meta = await api.validatePhotoForPlacement(file, 'category')
      setImageMeta(meta)
      if (meta.warning) {
        toast.info(meta.warning)
      }
      setUploadingImage(true)
      const result = await api.uploadPiecePhoto(file, {
        signal: controller.signal,
        returnDetails: true,
        onProgress: (pct) => setUploadProgress(pct),
      })
      if (uploadControllerRef.current !== controller) return
      const uploadedUrl = typeof result === 'string' ? result : result?.url
      const uploadedFileId = typeof result === 'object' ? result?.fileId || null : null
      if (sessionUploadedFileId) {
        api.cleanupUploadedPhoto(sessionUploadedFileId)
      }
      setSessionUploadedFileId(uploadedFileId)
      setFormData((prev) => ({ ...prev, image_url: uploadedUrl, image_key: '' }))
      toast.success('Image uploaded successfully.')
    } catch (err) {
      if (isAbortError(err)) return
      const rawErr = formatErrorMessage(err, 'Image upload failed. Please try again.')
      const msg = /imagekit/i.test(rawErr) ? 'Image upload failed. Please try again.' : rawErr
      setFormError(msg)
      toast.error(msg)
    } finally {
      if (uploadControllerRef.current === controller) {
        uploadControllerRef.current = null
        setUploadingImage(false)
        setUploadProgress(null)
      }
    }
  }

  const handleRemoveImage = () => {
    uploadControllerRef.current?.abort()
    setUploadingImage(false)
    setUploadProgress(null)
    if (sessionUploadedFileId) {
      api.cleanupUploadedPhoto(sessionUploadedFileId)
      setSessionUploadedFileId(null)
    }
    setFormData((prev) => ({ ...prev, image_url: '', image_key: '' }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (savingRef.current || uploadingImage) return
    setFormError(null)

    const trimmedName = formData.name.trim()
    const trimmedSlug = formData.slug.trim().toLowerCase()
    const parsedOrder = Number.parseInt(formData.sort_order, 10)

    if (!trimmedName) {
      setFormError('Category name is required.')
      return
    }
    if (!trimmedSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmedSlug)) {
      setFormError('Slug must use lowercase letters, numbers, and hyphens only (e.g. bow-tie).')
      return
    }
    if (Number.isNaN(parsedOrder) || parsedOrder < 0) {
      setFormError('Display order must be 0 or higher.')
      return
    }

    const payload = {
      name: trimmedName,
      slug: trimmedSlug,
      sort_order: parsedOrder,
      is_active: Boolean(formData.is_active),
      ...(formData.image_key
        ? { image_key: formData.image_key }
        : { image_url: formData.image_url ? formData.image_url : null }),
    }

    savingRef.current = true
    setSaving(true)
    try {
      if (editingId) {
        await api.updateCategory(editingId, payload)
        toast.success(`Category "${trimmedName}" updated.`)
      } else {
        await api.createCategory(payload)
        toast.success(`Category "${trimmedName}" created.`)
      }
      clearPublicApiCache()
      closeForm()
      await loadCategories()
    } catch (err) {
      setFormError(formatErrorMessage(err, 'Failed to save category.'))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const handleToggleActive = async (cat) => {
    if (actionBusyRef.current) return
    actionBusyRef.current = true
    setActionBusyId(cat.id)
    try {
      const updated = await api.updateCategory(cat.id, { is_active: !cat.is_active })
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? updated : c)))
      clearPublicApiCache()
      toast.success(
        updated.is_active
          ? `Category "${cat.name}" is now visible on storefront.`
          : `Category "${cat.name}" hidden from storefront.`
      )
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to update category visibility.'))
    } finally {
      actionBusyRef.current = false
      setActionBusyId(null)
    }
  }

  const handleMove = async (index, direction) => {
    if (actionBusyRef.current) return
    const target = index + direction
    if (target < 0 || target >= categories.length) return

    const nextOrder = [...categories]
    const [moved] = nextOrder.splice(index, 1)
    nextOrder.splice(target, 0, moved)

    actionBusyRef.current = true
    setActionBusyId(moved.id)
    try {
      const ordered = await api.reorderCategories(nextOrder.map((c) => c.id))
      setCategories(ordered)
      clearPublicApiCache()
      toast.success('Category order updated.')
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to reorder categories.'))
    } finally {
      actionBusyRef.current = false
      setActionBusyId(null)
    }
  }

  const previewImgUrl = formData.image_url ? photoUrl(formData.image_url, 480) : ''

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink tracking-tight">Categories</h1>
          <p className="text-sm text-ink-muted">
            Manage storefront category names, URL slugs, cover photographs, visibility, and display order.
          </p>
        </div>
        {!formOpen && (
          <button
            type="button"
            onClick={openCreateForm}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown hover:bg-brown-mid text-white font-semibold text-sm rounded-xl shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Category
          </button>
        )}
      </div>

      {loadError && (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span className="flex-1">{loadError}</span>
          <button
            type="button"
            onClick={loadCategories}
            className="px-3.5 py-2 min-h-[44px] bg-surface border border-beige hover:bg-cream rounded-lg text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Create / Edit Category Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-surface rounded-xl border border-beige p-5 sm:p-7 shadow-sm space-y-6"
        >
          <div className="flex items-center justify-between border-b border-beige pb-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">
                {editingId ? 'Edit Category' : 'Add Category'}
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Existing product assignments stay linked automatically when editing category details.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-ink-muted hover:text-brown hover:bg-beige/40 cursor-pointer"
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
            {/* Fields */}
            <div className="lg:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    Category Name <span className="text-brown">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={handleNameChange}
                    placeholder="e.g. Bow Tie"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    URL Slug <span className="text-brown">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.slug}
                    onChange={handleSlugChange}
                    placeholder="e.g. bow-tie"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm font-mono text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />
                  <p className="text-[11px] text-ink-muted mt-1">
                    Route: <code>/collections/{formData.slug || 'category-slug'}</code>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">Display Order</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.sort_order}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, sort_order: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige text-base lg:text-sm text-ink focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
                  />
                  <p className="text-[11px] text-ink-muted mt-1">
                    Lower numbers appear first across the storefront.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    Storefront Visibility
                  </label>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={formData.is_active}
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, is_active: !prev.is_active }))
                    }
                    className="w-full px-3.5 py-2 min-h-[44px] rounded-xl border border-beige bg-cream/70 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="text-sm font-medium text-ink">
                      {formData.is_active ? 'Visible on website' : 'Hidden from website'}
                    </span>
                    <span
                      className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors ${
                        formData.is_active ? 'bg-brown border-brown' : 'bg-beige border-beige'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          formData.is_active ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <label className="block text-sm font-semibold text-ink">
                  Category Cover Image <span className="text-xs font-normal text-ink-muted">(optional)</span>
                </label>
                <p className="text-xs text-ink-muted">
                  Upload a dedicated photograph for this category card, or leave blank to use a featured product photo or bespoke emblem.
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-cream hover:bg-brown text-brown hover:text-white border border-tan text-sm font-semibold transition-colors cursor-pointer">
                    {uploadingImage ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>
                      {uploadingImage
                        ? `Uploading image...${typeof uploadProgress === 'number' ? ` (${uploadProgress}%)` : ''}`
                        : previewImgUrl
                          ? 'Replace Image'
                          : 'Upload Image'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageUpload}
                      disabled={uploadingImage}
                      className="hidden"
                    />
                  </label>
                  {previewImgUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setImageMeta(null)
                        handleRemoveImage()
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-cream hover:bg-beige/40 hover:text-brown hover:border-brown/40 text-sm font-medium text-ink-muted transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" /> Remove Image
                    </button>
                  )}
                </div>
                <ImageUploadHint placement="category" meta={imageMeta} />
              </div>
            </div>

            {/* Live Card Preview */}
            <div className="lg:col-span-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Collection Card Preview
              </p>
              <div className="relative aspect-[4/5] max-w-[240px] rounded-2xl overflow-hidden border border-beige bg-brown shadow-xs">
                {previewImgUrl ? (
                  <img
                    src={previewImgUrl}
                    alt={formData.name || 'Category preview'}
                    className={`w-full h-full object-cover ${resolveCategoryObjectPosition(formData)}`}
                  />
                ) : (
                  <CategoryTileIcon slug={formData.slug} name={formData.name} />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#2B1D14]/90 via-[#4A2E1F]/25 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <h3 className="font-display text-xl font-bold leading-tight">
                    {formData.name.trim() || 'Category Name'}
                  </h3>
                  <p className="text-xs text-beige font-medium mt-0.5">
                    {formData.is_active ? 'Visible on storefront' : 'Hidden draft'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-beige flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
            <button
              type="button"
              onClick={closeForm}
              className="px-5 py-2.5 min-h-[44px] rounded-xl border border-beige bg-beige/40 hover:bg-cream text-ink font-semibold text-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white font-semibold text-sm shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Category'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Categories List */}
      {loading ? (
        <CardListSkeleton count={4} />
      ) : categories.length === 0 ? (
        <div className="bg-surface border border-beige rounded-xl p-10 text-center space-y-3">
          <p className="font-display text-xl font-bold text-ink">No categories yet</p>
          <p className="text-sm text-ink-muted">Add your first storefront category to get started.</p>
        </div>
      ) : (
        <div className="bg-surface rounded-xl border border-beige shadow-sm divide-y divide-beige overflow-hidden">
          {categories.map((cat, idx) => {
            const busy = actionBusyId === cat.id
            const thumbUrl = cat.image_url ? photoUrl(cat.image_url, 160) : resolveCategoryCoverUrl(cat) || ''
            return (
              <div
                key={cat.id}
                style={{ '--stagger-idx': idx }}
                className="admin-list-item p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-cream/40 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-16 rounded-xl overflow-hidden border border-beige bg-brown flex-shrink-0">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={cat.name}
                        className={`w-full h-full object-cover ${resolveCategoryObjectPosition(cat)}`}
                      />
                    ) : (
                      <CategoryTileIcon slug={cat.slug} name={cat.name} />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-ink truncate">
                        {cat.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          cat.is_active !== false
                            ? 'bg-cream text-brown border border-tan'
                            : 'bg-beige/40 text-ink-muted border border-beige'
                        }`}
                      >
                        {cat.is_active !== false ? 'Active' : 'Hidden'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                      <code>/collections/{cat.slug}</code>
                      <span>·</span>
                      <span>
                        {cat.product_count ?? 0} {(cat.product_count ?? 0) === 1 ? 'piece' : 'pieces'}
                      </span>
                      <span>·</span>
                      <span>Order #{cat.sort_order ?? 0}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:flex-shrink-0">
                  <button
                    type="button"
                    disabled={busy || idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    aria-label={`Move ${cat.name} up`}
                    className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-beige bg-cream hover:border-brown text-ink hover:text-brown disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy || idx === categories.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    aria-label={`Move ${cat.name} down`}
                    className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-beige bg-cream hover:border-brown text-ink hover:text-brown disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggleActive(cat)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-beige bg-cream hover:border-brown text-xs font-semibold text-ink hover:text-brown disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Updating...
                      </>
                    ) : cat.is_active !== false ? (
                      <>
                        <EyeOff className="w-4 h-4" /> Hide
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4" /> Show
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditForm(cat)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-cream hover:bg-brown text-brown hover:text-white border border-tan text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" /> Edit
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
