import React, { useState, useEffect, useRef } from 'react'
import {
  Upload,
  X,
  Loader2,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Globe,
  Star,
  AlertCircle,
  Eye,
  Tag,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, photoUrl } from '../../lib/api'
import { formatErrorMessage, isAbortError } from '../../lib/httpClient'
import { CATALOGUE_CATEGORIES, SHOP_CONFIG } from '../../config/shop'
import {
  FREE_SIZE_LABEL,
  NUMERIC_GARMENT_SIZES,
  STANDARD_LETTER_SIZES,
  normalizeSizeLabel,
  normalizeSizesList,
} from '../../lib/sizes'
import GarmentPlaceholder from './GarmentPlaceholder'
import ImageUploadHint from '../admin/ImageUploadHint'

const MAX_CONCURRENT_UPLOADS = 3

const DEFAULT_CATEGORIES = [...CATALOGUE_CATEGORIES.map((c) => c.category), 'Other']

const PRESET_SIZE_OPTIONS = [
  ...STANDARD_LETTER_SIZES,
  ...NUMERIC_GARMENT_SIZES,
  FREE_SIZE_LABEL,
]

function mergeCategoryOptions(dbCategories = []) {
  const seen = new Set()
  const merged = []
  for (const raw of [
    ...dbCategories.map((c) => (typeof c === 'string' ? c : c?.name)),
    ...CATALOGUE_CATEGORIES.map((c) => c.category),
  ]) {
    const name = String(raw || '').trim()
    if (!name || name.toLowerCase() === 'other') continue
    const lower = name.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    merged.push(name)
  }
  return [...merged, 'Other']
}

function isLegacyExternalPhotoUrl(photoUrl, photoKey) {
  if (!photoUrl || photoKey) return false
  if (photoUrl.startsWith('/')) return false
  try {
    const u = new URL(photoUrl)
    return u.hostname !== 'ik.imagekit.io' && !u.hostname.endsWith('.imagekit.io')
  } catch {
    return false
  }
}

function buildInitialPhotos(initialValues = {}, fallbackName = '') {
  if (Array.isArray(initialValues.photos) && initialValues.photos.length > 0) {
    return initialValues.photos.map((p, index) => ({
      localId: p.id || `existing-${index}-${p.photo_key}`,
      photo_key: p.photo_key || null,
      photo_url: p.url || (p.photo_key ? photoUrl(p.photo_key, 480) : ''),
      previewUrl: p.url ? photoUrl(p.url, 480) : p.photo_key || '',
      alt_text: p.alt_text || fallbackName || '',
      isLegacyExternal: isLegacyExternalPhotoUrl(p.url, p.photo_key),
      status: 'ready',
      stage: 'Image uploaded successfully.',
      progress: 100,
      isRetrying: false,
      uploadedFileId: null,
      isSessionUpload: false,
      fileSignature: null,
      error: null,
      file: null,
    }))
  }

  if (initialValues.photo_url) {
    return [
      {
        localId: 'existing-cover-0',
        photo_key: initialValues.photo_key || null,
        photo_url: initialValues.photo_url,
        previewUrl: photoUrl(initialValues.photo_url, 480),
        alt_text: fallbackName || '',
        isLegacyExternal: isLegacyExternalPhotoUrl(initialValues.photo_url, initialValues.photo_key),
        status: 'ready',
        stage: 'Image uploaded successfully.',
        progress: 100,
        isRetrying: false,
        uploadedFileId: null,
        isSessionUpload: false,
        fileSignature: null,
        error: null,
        file: null,
      },
    ]
  }

  return []
}

function buildFormState(initialValues = {}, categoryOptions = DEFAULT_CATEGORIES) {
  const matchedCat = categoryOptions.find(
    (c) => c !== 'Other' && c.toLowerCase() === String(initialValues.category || '').trim().toLowerCase()
  )
  const resolvedCategory = matchedCat || initialValues.category || ''
  const isCustomCategory = Boolean(resolvedCategory && !categoryOptions.includes(resolvedCategory))

  const rawAvailMap =
    initialValues.size_availability && typeof initialValues.size_availability === 'object'
      ? initialValues.size_availability
      : {}
  const baseSizes = normalizeSizesList(
    Array.isArray(initialValues.available_sizes) && initialValues.available_sizes.length > 0
      ? initialValues.available_sizes
      : initialValues.size || ''
  )
  const initialSizes = normalizeSizesList([...baseSizes, ...Object.keys(rawAvailMap)])
  const initialSizeAvailability = Object.fromEntries(
    initialSizes.map((sz) => [
      sz,
      Object.prototype.hasOwnProperty.call(rawAvailMap, sz)
        ? Boolean(rawAvailMap[sz])
        : baseSizes.includes(sz),
    ])
  )

  const rawListingType = ['sale', 'rent', 'both'].includes(initialValues.listing_type)
    ? initialValues.listing_type
    : 'both'
  const availableForRent =
    initialValues.available_for_rent !== undefined
      ? Boolean(initialValues.available_for_rent)
      : rawListingType === 'rent' || rawListingType === 'both'
  const availableForSale =
    initialValues.available_for_sale !== undefined
      ? Boolean(initialValues.available_for_sale)
      : rawListingType === 'sale' || rawListingType === 'both'

  return {
    sku: initialValues.sku ?? '',
    name: initialValues.name ?? '',
    category: isCustomCategory ? 'Other' : (resolvedCategory || categoryOptions[0]),
    customCategory: isCustomCategory ? resolvedCategory : '',
    available_sizes: initialSizes,
    size_availability: initialSizeAvailability,
    customSizeInput: '',
    color: initialValues.color ?? '',
    available_for_rent: availableForRent,
    available_for_sale: availableForSale,
    listing_type:
      availableForRent && availableForSale ? 'both' : availableForRent ? 'rent' : 'sale',
    sale_price:
      initialValues.sale_price !== null && initialValues.sale_price !== undefined
        ? String(initialValues.sale_price)
        : '',
    sale_discount:
      initialValues.sale_discount !== null &&
      initialValues.sale_discount !== undefined &&
      Number(initialValues.sale_discount) > 0
        ? String(initialValues.sale_discount)
        : '',
    rent_price:
      initialValues.rent_price !== null && initialValues.rent_price !== undefined
        ? String(initialValues.rent_price)
        : '',
    default_deposit:
      initialValues.default_deposit !== null && initialValues.default_deposit !== undefined
        ? String(initialValues.default_deposit)
        : '0',
    stock_quantity:
      initialValues.stock_quantity !== null && initialValues.stock_quantity !== undefined
        ? String(initialValues.stock_quantity)
        : initialValues.is_sold_out
          ? '0'
          : '1',
    status: initialValues.status || 'available',
    is_published: Boolean(initialValues.is_published),
    is_featured: Boolean(initialValues.is_featured),
    is_sold_out: Boolean(initialValues.is_sold_out),
    public_description: (initialValues.public_description ?? '').slice(0, 600),
  }
}

export default function PieceForm({
  initialValues = {},
  onSubmit,
  isSubmitting = false,
  submitText = 'Save Garment Piece',
  title = 'Piece Information',
  onCancel,
}) {
  const [categoryOptions, setCategoryOptions] = useState(DEFAULT_CATEGORIES)
  const [formData, setFormData] = useState(() => buildFormState(initialValues, DEFAULT_CATEGORIES))
  const [photos, setPhotos] = useState(() =>
    buildInitialPhotos(initialValues, initialValues.name || '')
  )
  const [errors, setErrors] = useState({})
  const objectUrlsRef = useRef(new Set())
  const pieceNameRef = useRef(formData.name)
  const isMountedRef = useRef(true)
  const uploadQueueRef = useRef([])
  const activeUploadsRef = useRef(new Map())

  useEffect(() => {
    const controller = new AbortController()
    api
      .getCategoriesList({ signal: controller.signal })
      .then((list) => {
        if (controller.signal.aborted || !Array.isArray(list) || list.length === 0) return
        const nextOptions = mergeCategoryOptions(list)
        setCategoryOptions(nextOptions)
        setFormData((prev) => {
          if (prev.category === 'Other' && prev.customCategory) {
            const matched = nextOptions.find(
              (c) => c !== 'Other' && c.toLowerCase() === prev.customCategory.trim().toLowerCase()
            )
            if (matched) {
              return { ...prev, category: matched, customCategory: '' }
            }
          }
          return prev
        })
      })
      .catch(() => {
        // Fallback to DEFAULT_CATEGORIES when offline or aborted
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    pieceNameRef.current = formData.name
  }, [formData.name])

  useEffect(() => {
    isMountedRef.current = true
    const urls = objectUrlsRef.current
    const activeUploads = activeUploadsRef.current
    const queue = uploadQueueRef.current
    return () => {
      isMountedRef.current = false
      queue.length = 0
      activeUploads.forEach((ctrl) => ctrl.abort())
      activeUploads.clear()
      urls.forEach((u) => URL.revokeObjectURL(u))
      urls.clear()
    }
  }, [])

  useEffect(() => {
    if (initialValues?.id) {
      uploadQueueRef.current.length = 0
      activeUploadsRef.current.forEach((ctrl) => ctrl.abort())
      activeUploadsRef.current.clear()
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u))
      objectUrlsRef.current.clear()
      setFormData(buildFormState(initialValues, categoryOptions))
      setPhotos(buildInitialPhotos(initialValues, initialValues.name || ''))
      setErrors({})
    }
  }, [initialValues, categoryOptions])

  const readyPhotos = photos.filter((p) => p.status === 'ready' && (p.photo_url || p.photo_key))
  const uploadingCount = photos.filter((p) => p.status === 'uploading').length
  const coverPhoto = readyPhotos[0] || null

  const startSingleUpload = (localId, file, isRetry = false) => {
    if (!isMountedRef.current) return
    if (activeUploadsRef.current.has(localId)) return

    const controller = new AbortController()
    activeUploadsRef.current.set(localId, controller)

    setPhotos((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? {
              ...item,
              status: 'uploading',
              stage: isRetry ? 'Retrying image upload...' : 'Uploading image...',
              progress: null,
              isRetrying: isRetry,
              error: null,
            }
          : item
      )
    )

    api
      .validatePhotoForPlacement(file, 'product')
      .then((meta) => {
        if (isMountedRef.current && !controller.signal.aborted) {
          setPhotos((prev) =>
            prev.map((item) => (item.localId === localId ? { ...item, uploadMeta: meta } : item))
          )
          if (meta.warning) {
            setErrors((prev) => ({ ...prev, photo: meta.warning }))
          }
        }
        return api.uploadPiecePhoto(file, {
          signal: controller.signal,
          returnDetails: true,
          onProgress: (pct) => {
            if (!isMountedRef.current || controller.signal.aborted) return
            setPhotos((prev) =>
              prev.map((item) =>
                item.localId === localId && item.status === 'uploading'
                  ? { ...item, progress: pct }
                  : item
              )
            )
          },
        })
      })
      .then((result) => {
        if (!isMountedRef.current || controller.signal.aborted) return
        const uploadedUrl = typeof result === 'string' ? result : result?.url
        const uploadedFileId = typeof result === 'object' ? result?.fileId || null : null
        setPhotos((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  status: 'ready',
                  stage: 'Image uploaded successfully.',
                  progress: 100,
                  isRetrying: false,
                  error: null,
                  photo_url: uploadedUrl,
                  photo_key: null,
                  uploadedFileId,
                  isSessionUpload: true,
                  file: null,
                }
              : item
          )
        )
      })
      .catch((err) => {
        if (!isMountedRef.current || controller.signal.aborted || isAbortError(err)) return
        const rawErr = formatErrorMessage(err, 'Image upload failed. Please try again.')
        const sanitizedErr = /imagekit/i.test(rawErr)
          ? 'Image upload failed. Please try again.'
          : rawErr
        const isValidationFailure =
          /unsupported|corrupted|empty|exceeds|must be 25mb|unable to read/i.test(sanitizedErr)
        setPhotos((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  status: 'error',
                  stage: 'Image upload failed. Please try again.',
                  progress: null,
                  isRetrying: false,
                  error: sanitizedErr || 'Image upload failed. Please try again.',
                  file: isValidationFailure ? null : item.file,
                }
              : item
          )
        )
      })
      .finally(() => {
        activeUploadsRef.current.delete(localId)
        if (isMountedRef.current) {
          drainUploadQueue()
        }
      })
  }

  function drainUploadQueue() {
    while (activeUploadsRef.current.size < MAX_CONCURRENT_UPLOADS && uploadQueueRef.current.length > 0) {
      const nextJob = uploadQueueRef.current.shift()
      if (nextJob && !activeUploadsRef.current.has(nextJob.localId)) {
        startSingleUpload(nextJob.localId, nextJob.file, Boolean(nextJob.isRetry))
      }
    }
  }

  const enqueuePhotoUpload = (localId, file, isRetry = false) => {
    if (
      activeUploadsRef.current.has(localId) ||
      uploadQueueRef.current.some((job) => job.localId === localId)
    ) {
      return
    }
    uploadQueueRef.current.push({ localId, file, isRetry })
    drainUploadQueue()
  }

  const handleFilesSelected = (e) => {
    const fileList = Array.from(e.target.files || [])
    e.target.value = ''
    if (fileList.length === 0) return

    const existingSignatures = new Set(
      photos.map((p) => p.fileSignature).filter(Boolean)
    )

    const uniqueFiles = []
    let skippedDuplicates = 0
    for (const file of fileList) {
      const sig = `${file.name}::${file.size}::${file.lastModified}`
      if (existingSignatures.has(sig)) {
        skippedDuplicates += 1
        continue
      }
      existingSignatures.add(sig)
      uniqueFiles.push({ file, sig })
    }

    const remainingSlots = Math.max(0, 12 - photos.length)
    const filesToProcess = uniqueFiles.slice(0, remainingSlots)

    if (uniqueFiles.length > remainingSlots) {
      setErrors((prev) => ({
        ...prev,
        photo: 'Maximum 12 photos per garment piece.',
      }))
    } else if (skippedDuplicates > 0) {
      setErrors((prev) => ({
        ...prev,
        photo:
          skippedDuplicates === 1
            ? 'Duplicate image skipped because it is already in the gallery.'
            : `${skippedDuplicates} duplicate images were skipped.`,
      }))
    } else if (errors.photo) {
      setErrors((prev) => ({ ...prev, photo: '' }))
    }

    const validJobs = []
    const newItems = []

    filesToProcess.forEach(({ file, sig }) => {
      const localId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

      const defaultAlt = (pieceNameRef.current || file.name.replace(/\.[^.]+$/, '')).trim()

      try {
        api.validatePhotoFile(file)
      } catch (err) {
        newItems.push({
          localId,
          photo_key: null,
          photo_url: '',
          previewUrl: '',
          alt_text: defaultAlt,
          status: 'error',
          stage: 'Image upload failed. Please try again.',
          progress: null,
          isRetrying: false,
          uploadedFileId: null,
          isSessionUpload: false,
          fileSignature: null,
          error: err.message,
          file: null,
        })
        return
      }

      const objectUrl = URL.createObjectURL(file)
      objectUrlsRef.current.add(objectUrl)

      newItems.push({
        localId,
        photo_key: null,
        photo_url: '',
        previewUrl: objectUrl,
        alt_text: defaultAlt,
        status: 'uploading',
        stage: 'Uploading image...',
        progress: null,
        isRetrying: false,
        uploadedFileId: null,
        isSessionUpload: false,
        fileSignature: sig,
        error: null,
        file,
      })

      validJobs.push({ localId, file })
    })

    if (newItems.length > 0) {
      setPhotos((prev) => [...prev, ...newItems])
    }
    validJobs.forEach((job) => enqueuePhotoUpload(job.localId, job.file, false))
  }

  const handleRetryPhoto = (localId) => {
    const target = photos.find((p) => p.localId === localId)
    if (!target || target.status !== 'error' || !target.file) return
    if (
      activeUploadsRef.current.has(localId) ||
      uploadQueueRef.current.some((job) => job.localId === localId)
    ) {
      return
    }
    setPhotos((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? {
              ...item,
              status: 'uploading',
              stage: 'Retrying image upload...',
              progress: null,
              isRetrying: true,
              error: null,
            }
          : item
      )
    )
    enqueuePhotoUpload(localId, target.file, true)
  }

  const movePhoto = (index, direction) => {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= photos.length) return
    setPhotos((prev) => {
      const next = [...prev]
      const [moved] = next.splice(index, 1)
      next.splice(targetIndex, 0, moved)
      return next
    })
  }

  const removePhotoAt = (localId) => {
    uploadQueueRef.current = uploadQueueRef.current.filter((job) => job.localId !== localId)
    const activeCtrl = activeUploadsRef.current.get(localId)
    if (activeCtrl) {
      activeCtrl.abort()
      activeUploadsRef.current.delete(localId)
    }

    const removedTarget = photos.find((p) => p.localId === localId)
    if (removedTarget?.isSessionUpload && removedTarget?.uploadedFileId) {
      api.cleanupUploadedPhoto(removedTarget.uploadedFileId)
    }

    setPhotos((prev) => {
      const target = prev.find((p) => p.localId === localId)
      if (target?.previewUrl && objectUrlsRef.current.has(target.previewUrl)) {
        URL.revokeObjectURL(target.previewUrl)
        objectUrlsRef.current.delete(target.previewUrl)
      }
      return prev.filter((p) => p.localId !== localId)
    })

    drainUploadQueue()
  }

  const updateAltText = (localId, value) => {
    setPhotos((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, alt_text: value } : item))
    )
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    if (name === 'public_description') {
      setFormData((prev) => ({ ...prev, [name]: value.slice(0, 600) }))
    } else if (name === 'stock_quantity') {
      const nextStock = value
      const numeric = Number.parseInt(nextStock, 10)
      setFormData((prev) => ({
        ...prev,
        stock_quantity: nextStock,
        is_sold_out: !Number.isNaN(numeric) && numeric <= 0 ? true : numeric > 0 ? false : prev.is_sold_out,
      }))
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }))
    }
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }))
    }
  }

  const toggleAvailability = (field) => {
    setFormData((prev) => {
      const nextRent = field === 'rent' ? !prev.available_for_rent : prev.available_for_rent
      const nextSale = field === 'sale' ? !prev.available_for_sale : prev.available_for_sale
      const nextListingType =
        nextRent && nextSale ? 'both' : nextRent ? 'rent' : nextSale ? 'sale' : prev.listing_type
      return {
        ...prev,
        available_for_rent: nextRent,
        available_for_sale: nextSale,
        listing_type: nextListingType,
      }
    })
    setErrors((prev) => ({
      ...prev,
      availability: '',
      sale_price: '',
      sale_discount: '',
      rent_price: '',
      default_deposit: '',
    }))
  }

  const validate = () => {
    const newErrors = {}
    if (!formData.name.trim()) newErrors.name = 'Piece name is required'
    if (formData.category === 'Other' && !formData.customCategory.trim()) {
      newErrors.category = 'Please specify custom category'
    }

    const supportsRent = Boolean(formData.available_for_rent)
    const supportsSale = Boolean(formData.available_for_sale)

    if (!supportsRent && !supportsSale) {
      newErrors.availability = 'Select at least one option (Available for Rent or Available for Sale)'
    }

    if (supportsRent) {
      const parsedRent = parseFloat(formData.rent_price)
      if (formData.rent_price === '' || formData.rent_price === null || Number.isNaN(parsedRent) || parsedRent <= 0) {
        newErrors.rent_price = 'Rental price must be greater than ₹0 when Rent is enabled'
      }
      if (formData.default_deposit !== '' && formData.default_deposit !== null) {
        const parsedDeposit = parseFloat(formData.default_deposit)
        if (Number.isNaN(parsedDeposit) || parsedDeposit < 0) {
          newErrors.default_deposit = 'Refundable deposit must be ₹0 or higher'
        }
      }
    }

    if (supportsSale) {
      const parsedSale = parseFloat(formData.sale_price)
      if (formData.sale_price === '' || formData.sale_price === null || Number.isNaN(parsedSale) || parsedSale <= 0) {
        newErrors.sale_price = 'Selling price must be greater than ₹0 when Sell is enabled'
      }
      if (formData.sale_discount !== '' && formData.sale_discount !== null) {
        const parsedDiscount = parseFloat(formData.sale_discount)
        if (Number.isNaN(parsedDiscount) || parsedDiscount < 0) {
          newErrors.sale_discount = 'Discount must be ₹0 or higher'
        } else if (!Number.isNaN(parsedSale) && parsedDiscount > parsedSale) {
          newErrors.sale_discount = 'Discount cannot exceed the selling price'
        }
      }
    }

    const parsedStock = Number.parseInt(formData.stock_quantity, 10)
    if (formData.stock_quantity === '' || Number.isNaN(parsedStock) || parsedStock < 0) {
      newErrors.stock_quantity = 'Stock quantity must be 0 or higher'
    }

    if (uploadingCount > 0) {
      newErrors.photo = 'Please wait for all photo uploads to finish before saving.'
    }
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (isSubmitting || uploadingCount > 0) return
    if (!validate()) return

    const finalName = formData.name.trim()
    const finalCategory =
      formData.category === 'Other' ? formData.customCategory.trim() : formData.category
    const normalizedSizes = normalizeSizesList(formData.available_sizes)
    const sizeAvailabilityMap = Object.fromEntries(
      normalizedSizes.map((sz) => [sz, formData.size_availability?.[sz] !== false])
    )
    const enabledSizes = normalizedSizes.filter((sz) => sizeAvailabilityMap[sz] !== false)
    const finalSize = enabledSizes.join(', ')
    const finalColor = String(formData.color || '').trim()
    const supportsRent = Boolean(formData.available_for_rent)
    const supportsSale = Boolean(formData.available_for_sale)
    const resolvedListingType =
      supportsRent && supportsSale ? 'both' : supportsRent ? 'rent' : 'sale'
    const parsedStock = Math.max(0, Number.parseInt(formData.stock_quantity, 10) || 0)

    const hasLegacyExternal = readyPhotos.some((p) => p.isLegacyExternal)
    const uploadedPhotos = readyPhotos
      .filter((p) => !p.isLegacyExternal)
      .map((p) => ({
        ...(p.photo_key ? { photo_key: p.photo_key } : {}),
        ...(p.photo_url ? { photo_url: p.photo_url } : {}),
        alt_text: (p.alt_text || '').trim() || finalName,
      }))

    // Keep an existing read-only legacy external URL out of admin write payloads
    const shouldOmitPhotos = hasLegacyExternal && uploadedPhotos.length === 0

    onSubmit({
      ...formData,
      sku: formData.sku.trim() || undefined,
      name: finalName,
      category: finalCategory,
      size: finalSize,
      available_sizes: enabledSizes,
      size_availability: sizeAvailabilityMap,
      color: finalColor || null,
      available_for_rent: supportsRent,
      available_for_sale: supportsSale,
      listing_type: resolvedListingType,
      sale_price:
        supportsSale && formData.sale_price !== '' && formData.sale_price !== null
          ? parseFloat(formData.sale_price)
          : null,
      sale_discount:
        supportsSale && formData.sale_discount !== '' && formData.sale_discount !== null
          ? parseFloat(formData.sale_discount)
          : 0,
      rent_price:
        supportsRent && formData.rent_price !== '' && formData.rent_price !== null
          ? parseFloat(formData.rent_price)
          : null,
      default_deposit:
        supportsRent && formData.default_deposit !== '' && formData.default_deposit !== null
          ? parseFloat(formData.default_deposit)
          : 0,
      stock_quantity: parsedStock,
      is_sold_out: parsedStock <= 0 ? true : Boolean(formData.is_sold_out),
      public_description: formData.public_description.trim(),
      ...(shouldOmitPhotos
        ? {}
        : {
            photos: uploadedPhotos,
            photo_url: uploadedPhotos[0]?.photo_url || '',
          }),
    })
  }

  const displayCategory =
    formData.category === 'Other'
      ? formData.customCategory.trim() || 'Garment'
      : formData.category
  const displaySize =
    formData.available_sizes.length > 0 ? formData.available_sizes.join(', ') : 'Not specified'

  const togglePresetSize = (sz) => {
    const normalized = normalizeSizeLabel(sz)
    if (!normalized) return
    setFormData((prev) => {
      const exists = prev.available_sizes.some((s) => s.toLowerCase() === normalized.toLowerCase())
      const next = exists
        ? prev.available_sizes.filter((s) => s.toLowerCase() !== normalized.toLowerCase())
        : normalizeSizesList([...prev.available_sizes, normalized])
      const nextAvail = { ...(prev.size_availability || {}) }
      if (exists) {
        delete nextAvail[normalized]
      } else if (nextAvail[normalized] === undefined) {
        nextAvail[normalized] = true
      }
      return { ...prev, available_sizes: next, size_availability: nextAvail }
    })
    if (errors.size) {
      setErrors((prev) => ({ ...prev, size: '' }))
    }
  }

  const toggleSizeStatus = (sz) => {
    setFormData((prev) => ({
      ...prev,
      size_availability: {
        ...(prev.size_availability || {}),
        [sz]: prev.size_availability?.[sz] === false,
      },
    }))
  }

  const handleAddCustomSize = () => {
    const raw = formData.customSizeInput || ''
    const added = normalizeSizesList(raw)
    if (added.length === 0) return
    setFormData((prev) => {
      const nextAvail = { ...(prev.size_availability || {}) }
      for (const sz of added) {
        if (nextAvail[sz] === undefined) nextAvail[sz] = true
      }
      return {
        ...prev,
        available_sizes: normalizeSizesList([...prev.available_sizes, ...added]),
        size_availability: nextAvail,
        customSizeInput: '',
      }
    })
    if (errors.size) {
      setErrors((prev) => ({ ...prev, size: '' }))
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-surface rounded-xl border border-sand p-5 sm:p-8 shadow-sm space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-sand pb-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-ink">{title}</h2>
          <p className="text-sm text-ink-muted">
            Fill in garment details, gallery photos, and public website visibility
          </p>
        </div>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-ink hover:text-maroon bg-ivory-soft border border-sand px-3.5 py-2 rounded-xl transition-colors min-h-[44px] self-start sm:self-auto cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Cancel
          </button>
        ) : (
          <Link
            to="/admin/inventory"
            className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-ink hover:text-maroon bg-ivory-soft border border-sand px-3.5 py-2 rounded-xl transition-colors min-h-[44px] self-start sm:self-auto"
          >
            <ArrowLeft className="w-4 h-4" /> Cancel
          </Link>
        )}
      </div>

      {/* Name Input */}
      <div>
        <label className="block text-sm font-semibold text-ink mb-1">
          Garment / Piece Name <span className="text-maroon">*</span>
        </label>
        <input
          type="text"
          name="name"
          value={formData.name}
          onChange={handleChange}
          placeholder="e.g. Champagne Embroidered Bridal Choli"
          className={`w-full px-3.5 py-3 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none transition-colors ${
            errors.name ? 'border-maroon focus:ring-maroon/20' : 'border-sand'
          }`}
        />
        {errors.name && <p className="text-xs font-semibold text-maroon mt-1">{errors.name}</p>}
      </div>

      {/* Category & Colour Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-ink mb-1">
            Category <span className="text-maroon">*</span>
          </label>
          <select
            name="category"
            value={formData.category}
            onChange={handleChange}
            className="w-full px-3.5 py-3 min-h-[44px] rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none bg-surface"
          >
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          {formData.category === 'Other' && (
            <input
              type="text"
              name="customCategory"
              value={formData.customCategory}
              onChange={handleChange}
              placeholder="Specify custom category"
              className="mt-2 w-full px-3.5 py-3 min-h-[44px] rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
            />
          )}
          {errors.category && <p className="text-xs font-semibold text-maroon mt-1">{errors.category}</p>}
        </div>

        {/* Colour (optional) */}
        <div>
          <label className="block text-sm font-semibold text-ink mb-1">
            Colour <span className="text-xs font-normal text-ink-muted">(optional)</span>
          </label>
          <input
            type="text"
            name="color"
            value={formData.color}
            onChange={handleChange}
            maxLength={60}
            placeholder="e.g. Maroon & Gold (optional)"
            className="w-full px-3.5 py-3 min-h-[44px] rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Size Management */}
      <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="block text-sm font-semibold text-ink">
              Available Sizes{' '}
              <span className="text-xs font-normal text-ink-muted">
                (select one or more, or leave empty for non-sized accessories)
              </span>
            </label>
            {formData.available_sizes.length > 0 && (
              <button
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, available_sizes: [] }))}
                className="text-xs font-semibold text-ink-muted hover:text-maroon underline underline-offset-2 cursor-pointer"
              >
                Clear sizes
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Standard garment sizes"
            className="flex flex-wrap gap-1.5"
          >
            {PRESET_SIZE_OPTIONS.map((sz) => {
              const selected = formData.available_sizes.some(
                (item) => item.toLowerCase() === sz.toLowerCase()
              )
              return (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => togglePresetSize(sz)}
                  className={`px-3 py-1.5 min-h-[38px] rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'bg-maroon text-ivory border-maroon shadow-xs'
                      : 'bg-ivory-soft/60 text-ink border-sand hover:border-maroon/45 hover:text-maroon'
                  }`}
                >
                  {sz}
                </button>
              )
            })}
          </div>

          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              name="customSizeInput"
              value={formData.customSizeInput}
              onChange={handleChange}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAddCustomSize()
                }
              }}
              maxLength={40}
              placeholder="Add custom size (e.g. Chest 40, Custom 41)"
              className="flex-1 px-3.5 py-2 min-h-[42px] rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddCustomSize}
              className="px-4 py-2 min-h-[42px] rounded-xl border border-sand bg-ivory hover:border-maroon hover:text-maroon text-xs sm:text-sm font-semibold text-ink transition-colors cursor-pointer"
            >
              Add Size
            </button>
          </div>

          {formData.available_sizes.length > 0 && (
            <div className="mt-3 p-3 rounded-xl border border-sand bg-ivory/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Size Availability (click status to toggle)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {formData.available_sizes.map((sz) => {
                  const isAvail = formData.size_availability?.[sz] !== false
                  return (
                    <div
                      key={sz}
                      className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                        isAvail
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                          : 'bg-gray-100 text-gray-500 border-gray-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSizeStatus(sz)}
                        aria-pressed={isAvail}
                        title={`Toggle ${sz} availability`}
                        className="inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span className={isAvail ? '' : 'line-through'}>{sz}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                            isAvail ? 'bg-emerald-600 text-white' : 'bg-gray-400 text-white'
                          }`}
                        >
                          {isAvail ? 'Available' : 'Unavailable'}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove size ${sz}`}
                        onClick={() => togglePresetSize(sz)}
                        className="p-0.5 rounded-full hover:bg-black/10 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {errors.size && <p className="text-xs font-semibold text-maroon mt-1">{errors.size}</p>}
      </div>

      {/* AVAILABILITY, INDEPENDENT RENT/SELL PRICING & INVENTORY */}
      {(() => {
        const showRentCard = Boolean(formData.available_for_rent)
        const showSaleCard = Boolean(formData.available_for_sale)
        return (
          <div className="space-y-5 pt-3 border-t border-sand">
            {/* AVAILABILITY */}
            <div className="space-y-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">
                  Availability <span className="text-maroon">*</span>
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Select one or both options. One garment record can appear in Rent, Sell, or both sections simultaneously.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    showRentCard
                      ? 'bg-gold-light/60 border-gold text-ink'
                      : 'bg-surface border-sand text-ink-muted hover:border-gold/60'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold text-ink">Available for Rent</div>
                    <div className="text-xs text-ink-muted">Enable rental bookings &amp; deposit</div>
                  </div>
                  <input
                    type="checkbox"
                    name="available_for_rent"
                    checked={showRentCard}
                    onChange={() => toggleAvailability('rent')}
                    className="w-5 h-5 accent-maroon rounded cursor-pointer"
                  />
                </label>

                <label
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    showSaleCard
                      ? 'bg-maroon-light/70 border-maroon-border text-ink'
                      : 'bg-surface border-sand text-ink-muted hover:border-maroon-border'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold text-ink">Available for Sale</div>
                    <div className="text-xs text-ink-muted">Enable direct purchase &amp; sell orders</div>
                  </div>
                  <input
                    type="checkbox"
                    name="available_for_sale"
                    checked={showSaleCard}
                    onChange={() => toggleAvailability('sale')}
                    className="w-5 h-5 accent-maroon rounded cursor-pointer"
                  />
                </label>
              </div>

              {errors.availability && (
                <p className="text-xs text-maroon font-semibold">{errors.availability}</p>
              )}

              {/* Live "How customers will see it" badge preview (no price) */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted bg-ivory/70 border border-sand rounded-xl px-3.5 py-2.5">
                <span className="font-semibold text-ink">How customers will see it:</span>
                {showRentCard && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gold-light text-ink border border-gold/50">
                    Rent
                  </span>
                )}
                {showSaleCard && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-maroon-light text-maroon border border-maroon-border">
                    Buy
                  </span>
                )}
                {!showRentCard && !showSaleCard && (
                  <span className="text-maroon font-semibold">Select at least one mode</span>
                )}
              </div>
            </div>

            {/* RENT PRICING (dynamically shown when Rent is enabled) */}
            <div className={`accordion-grid ${showRentCard ? 'is-open' : ''}`} aria-hidden={!showRentCard}>
              <div className="accordion-grid-inner">
                <div className="p-4 rounded-xl border border-sand bg-ivory/50 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-gold-dark">
                    Rent Pricing
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-ink mb-1">
                        Rental Price (₹) <span className="text-maroon">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted font-bold text-sm">
                          ₹
                        </span>
                        <input
                          type="number"
                          name="rent_price"
                          inputMode="numeric"
                          disabled={!showRentCard}
                          value={formData.rent_price}
                          onChange={handleChange}
                          placeholder="0"
                          min="0"
                          step="50"
                          className={`w-full pl-8 pr-4 py-2.5 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink bg-surface focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none ${
                            errors.rent_price ? 'border-maroon focus:ring-maroon/20' : 'border-sand'
                          }`}
                        />
                      </div>
                      <p className="text-xs text-ink-muted mt-1">
                        Rental rate per booking.
                      </p>
                      {errors.rent_price && <p className="text-xs font-semibold text-maroon mt-1">{errors.rent_price}</p>}
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-ink mb-1">
                        Refundable Deposit (₹)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted font-bold text-sm">
                          ₹
                        </span>
                        <input
                          type="number"
                          name="default_deposit"
                          inputMode="numeric"
                          disabled={!showRentCard}
                          value={formData.default_deposit}
                          onChange={handleChange}
                          placeholder="0"
                          min="0"
                          step="50"
                          className={`w-full pl-8 pr-4 py-2.5 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink bg-surface focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none ${
                            errors.default_deposit ? 'border-maroon focus:ring-maroon/20' : 'border-sand'
                          }`}
                        />
                      </div>
                      <p className="text-xs text-ink-muted mt-1">
                        Applies only to rental transactions.
                      </p>
                      {errors.default_deposit && (
                        <p className="text-xs font-semibold text-maroon mt-1">{errors.default_deposit}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* SELL PRICING (dynamically shown when Sell is enabled) */}
            <div className={`accordion-grid ${showSaleCard ? 'is-open' : ''}`} aria-hidden={!showSaleCard}>
              <div className="accordion-grid-inner">
                <div className="p-4 rounded-xl border border-sand bg-ivory/50 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-maroon">
                    Sell Pricing
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-ink mb-1">
                        Selling Price (₹) <span className="text-maroon">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted font-bold text-sm">
                          ₹
                        </span>
                        <input
                          type="number"
                          name="sale_price"
                          inputMode="numeric"
                          disabled={!showSaleCard}
                          value={formData.sale_price}
                          onChange={handleChange}
                          placeholder="0"
                          min="0"
                          step="50"
                          className={`w-full pl-8 pr-4 py-2.5 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink bg-surface focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none ${
                            errors.sale_price ? 'border-maroon focus:ring-maroon/20' : 'border-sand'
                          }`}
                        />
                      </div>
                      {errors.sale_price && <p className="text-xs font-semibold text-maroon mt-1">{errors.sale_price}</p>}
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-ink mb-1">
                        Discount (₹) <span className="text-xs font-normal text-ink-muted">(optional)</span>
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted font-bold text-sm">
                          ₹
                        </span>
                        <input
                          type="number"
                          name="sale_discount"
                          inputMode="numeric"
                          disabled={!showSaleCard}
                          value={formData.sale_discount}
                          onChange={handleChange}
                          placeholder="0"
                          min="0"
                          step="50"
                          className={`w-full pl-8 pr-4 py-2.5 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink bg-surface focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none ${
                            errors.sale_discount ? 'border-maroon focus:ring-maroon/20' : 'border-sand'
                          }`}
                        />
                      </div>
                      <p className="text-xs text-ink-muted mt-1">
                        Pre-filled on new sale orders.
                      </p>
                      {errors.sale_discount && (
                        <p className="text-xs font-semibold text-maroon mt-1">{errors.sale_discount}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* INVENTORY */}
            <div className="space-y-3 pt-1">
              <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">
                Inventory
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    Stock Quantity <span className="text-maroon">*</span>
                  </label>
                  <input
                    type="number"
                    name="stock_quantity"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={formData.stock_quantity}
                    onChange={handleChange}
                    className={`w-full px-3.5 py-3 min-h-[44px] rounded-xl border text-base lg:text-sm text-ink bg-surface focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none ${
                      errors.stock_quantity ? 'border-maroon focus:ring-maroon/20' : 'border-sand'
                    }`}
                  />
                  {errors.stock_quantity && (
                    <p className="text-xs font-semibold text-maroon mt-1">{errors.stock_quantity}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">
                    SKU <span className="text-xs font-normal text-ink-muted">(auto if blank)</span>
                  </label>
                  <input
                    type="text"
                    name="sku"
                    value={formData.sku}
                    onChange={handleChange}
                    maxLength={60}
                    placeholder={`e.g. ${SHOP_CONFIG.skuPrefix}0042`}
                    className="w-full px-3.5 py-3 min-h-[44px] rounded-xl border border-sand text-base lg:text-sm text-ink font-mono bg-surface focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-ink mb-1">Product Status</label>
                  <select
                    name="status"
                    value={formData.status}
                    onChange={handleChange}
                    className="w-full px-3.5 py-3 min-h-[44px] rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none bg-surface"
                  >
                    <option value="available">Available</option>
                    <option value="rented">Rented Out</option>
                    <option value="in_cleaning">In Cleaning</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Multi-Photo Gallery Manager */}
      <div className="space-y-3 pt-2 border-t border-sand">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <label className="block text-sm font-semibold text-ink">
              Garment Photo Gallery ({readyPhotos.length}/12)
            </label>
            <p className="text-xs text-ink-muted">
              Upload one or more photos. The first photo is the Cover image on the website.
            </p>
            <ImageUploadHint placement="product" />
          </div>
          <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-maroon-light hover:bg-maroon text-maroon hover:text-white border border-maroon-border font-semibold text-sm rounded-xl transition-colors cursor-pointer self-start sm:self-auto">
            <Upload className="w-4 h-4" />
            <span>Add Photos</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleFilesSelected}
              className="sr-only"
              disabled={photos.length >= 12}
            />
          </label>
        </div>

        {photos.length === 0 ? (
          <label className="block border-2 border-dashed border-sand rounded-xl p-6 text-center hover:border-maroon transition-colors bg-ivory cursor-pointer">
            <Upload className="w-8 h-8 text-ink-muted mx-auto mb-2" />
            <span className="text-sm font-semibold text-maroon hover:text-maroon-hover">
              Choose garment photos
            </span>
            <p className="text-xs text-ink-muted mt-1">
              PNG, JPG, WEBP up to 25MB each · Select multiple files
            </p>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleFilesSelected}
              className="sr-only"
            />
          </label>
        ) : (
          <div className="space-y-2.5">
            {photos.map((item, idx) => (
              <div
                key={item.localId}
                className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-sand bg-ivory/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-20 h-20 rounded-lg overflow-hidden border border-sand bg-maroon-deep flex-shrink-0 flex items-center justify-center">
                    {item.previewUrl ? (
                      <img
                        src={item.previewUrl}
                        alt={item.alt_text || 'Garment preview'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <AlertCircle className="w-6 h-6 text-gold-light" />
                    )}
                    {coverPhoto?.localId === item.localId && item.status === 'ready' && (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-maroon text-white text-[10px] font-bold uppercase tracking-wider shadow">
                        Cover
                      </span>
                    )}
                  </div>

                  {/* Mobile quick reorder/remove */}
                  <div className="flex sm:hidden items-center gap-1 ml-auto">
                    <button
                      type="button"
                      onClick={() => movePhoto(idx, -1)}
                      disabled={idx === 0}
                      className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-sand bg-surface text-ink disabled:opacity-40 cursor-pointer flex items-center justify-center"
                      aria-label="Move photo up"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePhoto(idx, 1)}
                      disabled={idx === photos.length - 1}
                      className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-sand bg-surface text-ink disabled:opacity-40 cursor-pointer flex items-center justify-center"
                      aria-label="Move photo down"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePhotoAt(item.localId)}
                      className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-maroon/35 bg-ivory-soft text-maroon cursor-pointer flex items-center justify-center"
                      aria-label="Remove photo"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      {item.status === 'uploading' && (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-maroon">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{item.stage || 'Uploading image...'}</span>
                          {typeof item.progress === 'number' && (
                            <span className="tabular-nums text-ink-muted">({item.progress}%)</span>
                          )}
                        </span>
                      )}
                      {item.status === 'ready' && (
                        <span className="font-semibold text-emerald-800">
                          {coverPhoto?.localId === item.localId ? 'Cover Photo' : `Photo #${idx + 1}`} · Image uploaded successfully.
                        </span>
                      )}
                      {item.status === 'error' && (
                        <span className="font-semibold text-maroon flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                          <span>{item.error || 'Image upload failed. Please try again.'}</span>
                        </span>
                      )}
                    </div>

                    {item.status === 'error' && item.file && (
                      <button
                        type="button"
                        onClick={() => handleRetryPhoto(item.localId)}
                        className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[44px] text-xs font-semibold text-maroon hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Retry
                      </button>
                    )}
                  </div>

                  {item.status === 'uploading' && (
                    <div
                      className="w-full h-1.5 rounded-full bg-sand overflow-hidden"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={typeof item.progress === 'number' ? item.progress : undefined}
                    >
                      {typeof item.progress === 'number' ? (
                        <div
                          className="h-full bg-maroon rounded-full transition-[width] duration-200"
                          style={{ width: `${Math.max(4, item.progress)}%` }}
                        />
                      ) : (
                        <div className="h-full w-full bg-maroon/65 animate-pulse rounded-full" />
                      )}
                    </div>
                  )}

                  {item.status === 'ready' && (
                    <div>
                      <label className="sr-only" htmlFor={`alt-${item.localId}`}>
                        Photo alt text
                      </label>
                      <input
                        id={`alt-${item.localId}`}
                        type="text"
                        value={item.alt_text}
                        onChange={(e) => updateAltText(item.localId, e.target.value)}
                        placeholder={formData.name.trim() || 'Alt text (defaults to piece name)'}
                        className="w-full px-3 py-2 min-h-[44px] rounded-lg border border-sand bg-surface text-base lg:text-xs text-ink focus:ring-2 focus:ring-maroon/20 focus:border-maroon focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* Desktop reorder/remove */}
                <div className="hidden sm:flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => movePhoto(idx, -1)}
                    disabled={idx === 0}
                    className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-sand bg-surface text-ink hover:bg-ivory-soft disabled:opacity-40 cursor-pointer flex items-center justify-center"
                    title="Move up"
                    aria-label="Move photo up"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => movePhoto(idx, 1)}
                    disabled={idx === photos.length - 1}
                    className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-sand bg-surface text-ink hover:bg-ivory-soft disabled:opacity-40 cursor-pointer flex items-center justify-center"
                    title="Move down"
                    aria-label="Move photo down"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removePhotoAt(item.localId)}
                    className="p-2 min-w-[44px] min-h-[44px] rounded-lg border border-maroon/35 bg-ivory-soft text-maroon hover:bg-sand/60 cursor-pointer flex items-center justify-center"
                    title="Remove photo"
                    aria-label="Remove photo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {errors.photo && <p className="text-xs font-semibold text-maroon mt-1">{errors.photo}</p>}
      </div>

      {/* Website Listing + Live Public Preview */}
      <div className="pt-4 border-t border-sand grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Website Listing Controls */}
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-maroon" />
            <div>
              <h3 className="font-display text-xl font-bold text-ink leading-tight">
                Website Listing
              </h3>
              <p className="text-xs text-ink-muted">
                Control whether customers see this piece on the public showcase
              </p>
            </div>
          </div>

          {/* Published Toggle */}
          <div className="p-4 rounded-xl border border-sand bg-ivory/70 space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-ink">Publish on website</div>
                <p className="text-xs text-ink-muted">
                  Only published pieces appear in the public {SHOP_CONFIG.name} catalogue.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={formData.is_published}
                aria-label="Publish on website"
                onClick={() => {
                  const nextPublished = !formData.is_published
                  if (
                    nextPublished &&
                    readyPhotos.length === 0 &&
                    typeof window !== 'undefined' &&
                    !window.confirm('No photo yet. A placeholder will be shown on the website. Publish anyway?')
                  ) {
                    return
                  }
                  setFormData((prev) => ({ ...prev, is_published: nextPublished }))
                  if (errors.publish) setErrors((prev) => ({ ...prev, publish: '' }))
                }}
                className="min-w-[48px] min-h-[44px] inline-flex items-center justify-center flex-shrink-0 cursor-pointer"
              >
                <span
                  className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${
                    formData.is_published
                      ? 'bg-maroon border-maroon'
                      : 'bg-sand border-sand'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      formData.is_published ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
            {readyPhotos.length === 0 && (
              <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                No photo uploaded yet — a placeholder will be shown on the website until you add photos.
              </p>
            )}
            {errors.publish && <p className="text-xs text-maroon font-medium">{errors.publish}</p>}
          </div>

          {/* Mode Badges on Website Preview (no prices) */}
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {(formData.listing_type === 'sale' || formData.listing_type === 'both') && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-maroon-light text-maroon border border-maroon-border">
                Buy
              </span>
            )}
            {(formData.listing_type === 'rent' || formData.listing_type === 'both') && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold-light text-ink border border-gold/50">
                Rent
              </span>
            )}
          </div>

          {/* Featured & Sold out toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-sand bg-surface cursor-pointer hover:border-gold transition-colors">
              <div>
                <div className="text-sm font-semibold text-ink flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-gold-dark" />
                  Featured
                </div>
                <div className="text-xs text-ink-muted">Highlight on home page</div>
              </div>
              <input
                type="checkbox"
                checked={formData.is_featured}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, is_featured: e.target.checked }))
                }
                className="w-5 h-5 accent-maroon rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-sand bg-surface cursor-pointer hover:border-maroon-border transition-colors">
              <div>
                <div className="text-sm font-semibold text-ink">Sold out</div>
                <div className="text-xs text-ink-muted">Show sold out tag publicly</div>
              </div>
              <input
                type="checkbox"
                checked={formData.is_sold_out}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, is_sold_out: e.target.checked }))
                }
                className="w-5 h-5 accent-maroon rounded cursor-pointer"
              />
            </label>
          </div>

          {/* Public Description */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="public_description"
                className="block text-sm font-semibold text-ink"
              >
                Description for website
              </label>
              <span
                className={`text-xs font-medium ${
                  formData.public_description.length >= 580 ? 'text-maroon' : 'text-ink-muted'
                }`}
              >
                {formData.public_description.length} / 600
              </span>
            </div>
            <textarea
              id="public_description"
              name="public_description"
              rows={3}
              maxLength={600}
              value={formData.public_description}
              onChange={handleChange}
              placeholder="Describe the fabric, embroidery, styling notes, or occasions (no prices)."
              className="w-full px-3.5 py-2.5 rounded-xl border border-sand text-base lg:text-sm text-ink focus:ring-2 focus:ring-maroon/25 focus:border-maroon focus:outline-none"
            />
          </div>
        </div>

        {/* Live Public Preview Mini Card */}
        <div className="lg:col-span-5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gold-dark mb-2.5">
            <Eye className="w-4 h-4" />
            <span>Public Website Preview</span>
          </div>
          <div className="bg-ivory rounded-2xl border border-sand p-3.5 shadow-sm max-w-sm">
            <div className="bg-surface rounded-xl border border-sand overflow-hidden">
              <div className="relative aspect-[4/3] w-full bg-maroon-deep overflow-hidden flex items-center justify-center">
                {coverPhoto?.previewUrl ? (
                  <img
                    src={coverPhoto.previewUrl}
                    alt={coverPhoto.alt_text || formData.name || 'Preview'}
                    className="w-full h-full object-cover"
                  />
                ) : null}
                <GarmentPlaceholder category={displayCategory} hidden={Boolean(coverPhoto?.previewUrl)} />

                <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                  {formData.is_featured && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold-light text-ink border border-gold/50 shadow-xs">
                      Featured
                    </span>
                  )}
                </div>

                {formData.is_sold_out && (
                  <span className="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-ink text-ivory shadow">
                    Sold Out
                  </span>
                )}
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-maroon bg-maroon-light border border-maroon-border px-2 py-0.5 rounded font-semibold uppercase tracking-wider">
                    <Tag className="w-3 h-3" />
                    {displayCategory}
                  </span>
                  <span className="text-ink-muted font-medium">Size: {displaySize}</span>
                </div>

                <h4 className="font-display text-lg font-bold text-ink leading-snug line-clamp-1">
                  {formData.name.trim() || 'Garment Name'}
                </h4>

                {formData.public_description.trim() ? (
                  <p className="text-xs text-ink-muted line-clamp-2">
                    {formData.public_description.trim()}
                  </p>
                ) : (
                  <p className="text-xs text-ink-muted italic">
                    Add a public description to appear on the product page.
                  </p>
                )}

                <div className="pt-2 border-t border-sand flex items-center justify-between text-xs">
                  <span
                    className={`font-semibold ${
                      formData.is_published ? 'text-emerald-800' : 'text-ink-muted'
                    }`}
                  >
                    {formData.is_published ? 'Live on website' : 'Hidden draft'}
                  </span>
                  <span className="font-semibold text-maroon">Enquire &rarr;</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Submit Button (sticky mobile bar) */}
      <div className="sticky bottom-0 z-20 -mx-5 sm:mx-0 px-5 sm:px-0 py-3 sm:py-0 sm:pt-4 bg-surface/95 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border-t border-sand flex flex-col-reverse sm:flex-row justify-end gap-3">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-3 rounded-xl border border-sand text-sm font-semibold text-ink hover:bg-ivory-soft transition-colors min-h-[44px] cursor-pointer"
          >
            Cancel
          </button>
        ) : (
          <Link
            to="/admin/inventory"
            className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-3 rounded-xl border border-sand text-sm font-semibold text-ink hover:bg-ivory-soft transition-colors min-h-[44px]"
          >
            Cancel
          </Link>
        )}
        <button
          type="submit"
          disabled={isSubmitting || uploadingCount > 0}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-maroon hover:bg-maroon-hover text-white font-semibold text-sm transition-colors shadow-sm disabled:opacity-50 min-h-[44px] cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Saving...
            </>
          ) : uploadingCount > 0 ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Uploading photos...
            </>
          ) : (
            submitText
          )}
        </button>
      </div>
    </form>
  )
}
