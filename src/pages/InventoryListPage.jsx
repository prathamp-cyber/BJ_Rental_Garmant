import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Plus,
  Search,
  RefreshCw,
  Shirt,
  AlertCircle,
  CheckSquare,
  Globe,
  EyeOff,
  Star,
  X,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react'
import { api } from '../lib/api'
import { formatErrorMessage, isAbortError } from '../lib/httpClient'
import { useFocusAndSyncRefresh } from '../lib/sync'
import { useToast } from '../lib/ToastContext'
import { CATALOGUE_CATEGORIES } from '../config/shop'
import PieceCard from '../components/inventory/PieceCard'
import DeletePieceModal from '../components/inventory/DeletePieceModal'
import ConfirmModal from '../components/ui/ConfirmModal'
import { GridCardsSkeleton } from '../components/ui/Skeleton'
import Pagination from '../components/ui/Pagination'
import ListFilterHeader from '../components/ui/ListFilterHeader'

export default function InventoryListPage() {
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [pieces, setPieces] = useState([])
  const [categories, setCategories] = useState(['ALL'])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Filter & Pagination States synced with URL query params
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '')
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '')
  const selectedCategory = searchParams.get('category') || 'ALL'
  const selectedStatus = searchParams.get('status') || 'ALL'
  const selectedPublished = searchParams.get('published') || 'ALL'
  const selectedMode = searchParams.get('mode') || 'ALL'
  const [filtersOpenMobile, setFiltersOpenMobile] = useState(false)

  const updateUrlParam = useCallback(
    (key, val) => {
      const next = new URLSearchParams(searchParams)
      if (!val || val === 'ALL') {
        next.delete(key)
      } else {
        next.set(key, val)
      }
      setSearchParams(next, { replace: false })
    },
    [searchParams, setSearchParams]
  )

  const setSelectedCategory = (val) => updateUrlParam('category', val)
  const setSelectedStatus = (val) => updateUrlParam('status', val)
  const setSelectedPublished = (val) => updateUrlParam('published', val)
  const setSelectedMode = (val) => updateUrlParam('mode', val)

  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize] = useState(24)
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)

  // Multi-select & Bulk Actions State
  const [selectedIds, setSelectedIds] = useState([])
  const [bulkLoading, setBulkLoading] = useState(false)
  const [pieceToDelete, setPieceToDelete] = useState(null)
  const [publishConfirmCount, setPublishConfirmCount] = useState(0)
  const [deletingPiece, setDeletingPiece] = useState(false)
  const piecesControllerRef = useRef(null)
  const bulkLoadingRef = useRef(false)
  const deleteBusyRef = useRef(false)

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery)
    }, 300)
    return () => clearTimeout(handler)
  }, [searchQuery])

  useEffect(() => {
    setCurrentPage(1)
    setSelectedIds([])
  }, [debouncedSearch, selectedCategory, selectedStatus, selectedPublished, selectedMode])

  useEffect(() => {
    const controller = new AbortController()
    const fetchCategories = async () => {
      try {
        const cats = await api.getCategories({ signal: controller.signal })
        if (!controller.signal.aborted) {
          const merged = []
          const seen = new Set()
          for (const item of [...cats, ...CATALOGUE_CATEGORIES.map((c) => c.category)]) {
            const name = String(item || '').trim()
            if (!name || name === 'ALL') continue
            const lower = name.toLowerCase()
            if (seen.has(lower)) continue
            seen.add(lower)
            merged.push(name)
          }
          setCategories(['ALL', ...merged])
        }
      } catch (err) {
        if (isAbortError(err)) return
        console.error('Failed to load categories:', err)
        toast.warning(formatErrorMessage(err, 'Failed to load category filter options.'))
      }
    }
    fetchCategories()
    return () => controller.abort()
  }, [toast])

  const fetchPieces = useCallback(async ({ silent = false } = {}) => {
    if (piecesControllerRef.current) {
      piecesControllerRef.current.abort()
    }
    const controller = new AbortController()
    piecesControllerRef.current = controller

    if (!silent) {
      setLoading(true)
    }
    setError(null)
    try {
      const res = await api.getPaginatedPieces({
        page: currentPage,
        pageSize,
        search: debouncedSearch,
        category: selectedCategory,
        status: selectedStatus,
        published: selectedPublished,
        mode: selectedMode === 'sale' || selectedMode === 'rent' ? selectedMode : 'ALL',
        listingType: selectedMode === 'both' ? 'both' : 'ALL',
        signal: controller.signal,
      })
      if (piecesControllerRef.current !== controller) return
      setPieces(res.pieces)
      setTotalCount(res.totalCount)
      setTotalPages(res.totalPages)
    } catch (err) {
      if (isAbortError(err) || piecesControllerRef.current !== controller) return
      console.error('Error fetching inventory:', err)
      setError(formatErrorMessage(err, 'Failed to load inventory pieces.'))
    } finally {
      if (piecesControllerRef.current === controller) {
        piecesControllerRef.current = null
        setLoading(false)
      }
    }
  }, [currentPage, pageSize, debouncedSearch, selectedCategory, selectedStatus, selectedPublished, selectedMode])

  useEffect(() => {
    fetchPieces()
    return () => {
      if (piecesControllerRef.current) {
        piecesControllerRef.current.abort()
      }
    }
  }, [fetchPieces])

  useFocusAndSyncRefresh(
    () => fetchPieces({ silent: true }),
    { pause: Boolean(pieceToDelete) || bulkLoading || deletingPiece }
  )

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage)
      setSelectedIds([])
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const handleClearFilters = () => {
    setSearchQuery('')
    setDebouncedSearch('')
    setSearchParams({}, { replace: false })
    setCurrentPage(1)
    setSelectedIds([])
  }

  const togglePieceSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const pageIds = pieces.map((p) => p.id)
  const allOnPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))

  const handleToggleSelectAllOnPage = () => {
    if (allOnPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)))
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...pageIds])])
    }
  }

  const executeBulkAction = async (action) => {
    if (selectedIds.length === 0 || bulkLoading || bulkLoadingRef.current) return

    bulkLoadingRef.current = true
    setBulkLoading(true)

    const pieceNameMap = new Map(pieces.map((p) => [p.id, p.name]))

    try {
      const result = await api.bulkPiecesAction(selectedIds, action)
      const enrichedResults = (result.results || []).map((item) => ({
        ...item,
        name: pieceNameMap.get(item.id) || item.id,
        warnings: Array.isArray(item.warnings) ? item.warnings : [],
      }))
      const warningItems = enrichedResults.filter((r) => r.ok && r.warnings.length > 0)
      const failedItems = enrichedResults.filter((r) => !r.ok)
      const summary = {
        succeeded: result.summary?.succeeded ?? 0,
        failed: result.summary?.failed ?? failedItems.length,
        warnings: warningItems.length,
      }

      if (summary.failed > 0) {
        const failedPreview = failedItems
          .slice(0, 2)
          .map((r) => `${r.name}: ${r.error}`)
          .join('; ')
        toast.error(
          `Bulk ${action}: ${summary.succeeded} succeeded, ${summary.failed} failed${
            failedPreview ? ` (${failedPreview})` : ''
          }.`
        )
      } else if (summary.warnings > 0) {
        toast.warning(
          `Bulk ${action}: ${summary.succeeded} updated (${summary.warnings} published without a photo).`
        )
      } else {
        toast.success(`Bulk ${action}: ${summary.succeeded} garment(s) updated.`)
      }

      await fetchPieces()
      // Keep only failed IDs selected so user can easily inspect/fix them
      setSelectedIds(failedItems.map((r) => r.id))
    } catch (err) {
      console.error('Bulk action error:', err)
      toast.error(formatErrorMessage(err, `Bulk ${action} failed.`))
    } finally {
      bulkLoadingRef.current = false
      setBulkLoading(false)
    }
  }

  const handleBulkAction = async (action) => {
    if (selectedIds.length === 0 || bulkLoading || bulkLoadingRef.current) return

    if (action === 'publish') {
      const selectedWithoutPhoto = pieces.filter(
        (p) =>
          selectedIds.includes(p.id) &&
          !(Number(p.photo_count ?? (p.photos?.length || (p.photo_url ? 1 : 0))) > 0)
      )
      if (selectedWithoutPhoto.length > 0) {
        setPublishConfirmCount(selectedWithoutPhoto.length)
        return
      }
    }

    await executeBulkAction(action)
  }

  const handleConfirmDelete = async (piece, { force = false } = {}) => {
    if (!piece || deleteBusyRef.current) return
    deleteBusyRef.current = true
    setDeletingPiece(true)
    try {
      const res = await api.deletePiece(piece.id, { force })
      setPieceToDelete(null)
      setSelectedIds((prev) => prev.filter((id) => id !== piece.id))
      toast.success(
        res?.message || `"${piece.name}" was removed from inventory and the website.`
      )
      await fetchPieces()
    } catch (err) {
      if (err?.status === 409 && err?.payload?.requiresConfirmation) {
        const refs = Array.isArray(err.payload.activeBookings)
          ? err.payload.activeBookings.map((b) => b.booking_no).filter(Boolean)
          : []
        setPieceToDelete({
          ...piece,
          active_booking_count: Math.max(1, refs.length),
          active_booking_refs: refs,
        })
      } else {
        toast.error(formatErrorMessage(err, `Failed to delete "${piece.name}".`))
        setPieceToDelete(null)
      }
    } finally {
      deleteBusyRef.current = false
      setDeletingPiece(false)
    }
  }

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    selectedCategory !== 'ALL' ||
    selectedStatus !== 'ALL' ||
    selectedPublished !== 'ALL' ||
    selectedMode !== 'ALL'

  const activeFilterParts = [
    selectedStatus !== 'ALL' ? `Status: ${selectedStatus}` : '',
    selectedCategory !== 'ALL' ? `Category: ${selectedCategory}` : '',
    selectedPublished !== 'ALL' ? (selectedPublished === 'true' ? 'Published' : 'Draft') : '',
    selectedMode !== 'ALL' ? `Mode: ${selectedMode}` : '',
    debouncedSearch ? `"${debouncedSearch}"` : '',
  ].filter(Boolean)

  return (
    <div className="space-y-6">
      <ListFilterHeader
        filterLabel={activeFilterParts.join(' · ')}
        onClearFilter={activeFilterParts.length > 0 ? handleClearFilters : undefined}
      />

      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-semibold text-ink tracking-tight">
            Garment Inventory
          </h1>
          <p className="text-sm text-ink-muted">
            Manage garment stock, website publishing, featured items, and bulk visibility.
          </p>
        </div>
        <Link
          to="/admin/inventory/new"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown hover:bg-brown-mid text-white font-semibold text-sm rounded-xl shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add New Piece
        </Link>
      </div>

      {/* Filter and Search Bar (collapsible extra selects on small phones) */}
      <div className="bg-surface p-3.5 sm:p-4 rounded-xl border border-beige shadow-sm space-y-3">
        <div className="flex sm:hidden items-center justify-between gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            <input
              type="text"
              placeholder="Search name or SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-base text-ink border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpenMobile((prev) => !prev)}
            aria-expanded={filtersOpenMobile}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-xl border text-xs font-semibold flex-shrink-0 cursor-pointer ${
              filtersOpenMobile ||
              selectedCategory !== 'ALL' ||
              selectedStatus !== 'ALL' ||
              selectedPublished !== 'ALL'
                ? 'bg-cream text-brown border-tan'
                : 'bg-beige/40 text-ink border-beige'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
          </button>
        </div>

        <div
          className={`${
            filtersOpenMobile ? 'grid' : 'hidden sm:grid'
          } grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3`}
        >
          <div className="hidden sm:block relative lg:col-span-5">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            <input
              type="text"
              placeholder="Search garments by name or SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-base lg:text-sm text-ink border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter by category"
              className="w-full px-3.5 py-2.5 min-h-[44px] text-base lg:text-sm border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none bg-surface text-ink font-medium"
            >
              <option value="ALL">All Categories</option>
              {categories
                .filter((c) => c !== 'ALL')
                .map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              aria-label="Filter by stock status"
              className="w-full px-3.5 py-2.5 min-h-[44px] text-base lg:text-sm border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none bg-surface text-ink font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="available">Available</option>
              <option value="rented">Rented Out</option>
              <option value="in_cleaning">In Cleaning</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedPublished}
              onChange={(e) => setSelectedPublished(e.target.value)}
              aria-label="Filter by website publish status"
              className="w-full px-3.5 py-2.5 min-h-[44px] text-base lg:text-sm border border-beige rounded-xl focus:ring-2 focus:ring-brown/25 focus:border-brown focus:outline-none bg-surface text-ink font-medium"
            >
              <option value="ALL">All Website Status</option>
              <option value="true">Published</option>
              <option value="false">Unpublished</option>
            </select>
          </div>
        </div>

        {/* Availability Filter Chips: All | Sale | Rent | Both */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-beige/60">
          <span className="text-xs font-semibold text-ink-muted mr-1">Availability:</span>
          {[
            { value: 'ALL', label: 'All' },
            { value: 'sale', label: 'Sale' },
            { value: 'rent', label: 'Rent' },
            { value: 'both', label: 'Both' },
          ].map((chip) => {
            const active = selectedMode === chip.value
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => setSelectedMode(chip.value)}
                className={`px-3.5 py-1.5 min-h-[36px] rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-brown text-white border-brown shadow-xs'
                    : 'bg-beige/40 text-ink border-beige hover:border-brown/40'
                }`}
              >
                {chip.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Multi-Select & Bulk Action Toolbar */}
      {!loading && !error && pieces.length > 0 && (
        <div className="bg-surface px-4 py-3 rounded-xl border border-beige shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleToggleSelectAllOnPage}
              className="inline-flex items-center gap-2 px-3 py-2 min-h-[44px] rounded-lg border border-beige bg-beige/40 hover:bg-cream text-xs sm:text-sm font-semibold text-ink transition-colors cursor-pointer"
            >
              <CheckSquare className="w-4 h-4 text-brown" />
              {allOnPageSelected ? 'Deselect Page' : 'Select All on Page'}
            </button>
            <span className="text-xs sm:text-sm font-medium text-ink-muted">
              {selectedIds.length > 0
                ? `${selectedIds.length} garment${selectedIds.length === 1 ? '' : 's'} selected`
                : 'Use card checkboxes for bulk website actions'}
            </span>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkLoading}
                onClick={() => handleBulkAction('publish')}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg bg-brown hover:bg-brown-mid text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {bulkLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                Publish
              </button>
              <button
                type="button"
                disabled={bulkLoading}
                onClick={() => handleBulkAction('unpublish')}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg border border-beige bg-surface hover:bg-beige/40 text-ink text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
                Unpublish
              </button>
              <button
                type="button"
                disabled={bulkLoading}
                onClick={() => handleBulkAction('feature')}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg border border-tan/50 bg-beige hover:bg-tan/75 text-ink text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Star className="w-3.5 h-3.5" />
                Feature
              </button>
              <button
                type="button"
                disabled={bulkLoading}
                onClick={() => handleBulkAction('unfeature')}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg border border-beige bg-surface hover:bg-beige/40 text-ink-muted text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                Unfeature
              </button>
              <button
                type="button"
                disabled={bulkLoading}
                onClick={() => setSelectedIds([])}
                className="inline-flex items-center gap-1 px-3 py-2 min-h-[44px] text-xs font-semibold text-ink-muted hover:text-brown cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> Clear
              </button>
            </div>
          )}
        </div>
      )}

      {/* Content Area */}
      {loading ? (
        <GridCardsSkeleton count={8} />
      ) : error ? (
        <div className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <div className="flex-1 text-sm font-medium">{error}</div>
          <button
            onClick={fetchPieces}
            className="px-3.5 py-1.5 min-h-[36px] bg-surface border border-beige hover:bg-cream text-ink font-semibold text-xs rounded-lg transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : pieces.length === 0 ? (
        <div className="bg-surface rounded-xl border border-beige p-8 sm:p-12 text-center max-w-md mx-auto my-8 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-cream flex items-center justify-center mx-auto mb-4 text-brown">
            <Shirt className="w-6 h-6" />
          </div>
          <h3 className="font-display text-xl font-bold text-ink mb-1">
            {totalCount === 0 && !hasActiveFilters
              ? 'No inventory pieces yet'
              : 'No matching pieces found'}
          </h3>
          <p className="text-sm text-ink-muted mb-6">
            {totalCount === 0 && !hasActiveFilters
              ? 'Next steps: add your Bridal outfits, Cholis, Gowns, and Indo-Western Sarees, upload product photos, set prices, and publish to make them live on the storefront.'
              : 'Try clearing your search query or filters.'}
          </p>
          {totalCount === 0 && !hasActiveFilters ? (
            <Link
              to="/admin/inventory/new"
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown text-white rounded-xl text-sm font-semibold hover:bg-brown-mid"
            >
              <Plus className="w-4 h-4" /> Add First Piece
            </Link>
          ) : (
            <button
              onClick={handleClearFilters}
              className="px-4 py-2.5 min-h-[44px] border border-beige text-ink rounded-xl text-sm font-semibold hover:bg-beige/40 transition-colors cursor-pointer"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {pieces.map((piece, idx) => (
              <div
                key={piece.id}
                className="admin-list-item h-full flex flex-col"
                style={{ '--stagger-idx': idx }}
              >
                <PieceCard
                  piece={piece}
                  selectable
                  selected={selectedIds.includes(piece.id)}
                  onToggleSelect={togglePieceSelect}
                  onRequestDelete={setPieceToDelete}
                />
              </div>
            ))}
          </div>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalCount}
            pageSize={pageSize}
            onPageChange={handlePageChange}
            loading={loading}
          />
        </>
      )}

      <DeletePieceModal
        piece={pieceToDelete}
        isDeleting={deletingPiece}
        onCancel={() => !deletingPiece && setPieceToDelete(null)}
        onConfirm={handleConfirmDelete}
      />

      <ConfirmModal
        open={publishConfirmCount > 0}
        title="Publish without photo?"
        message={`${publishConfirmCount} selected ${publishConfirmCount === 1 ? 'piece has' : 'pieces have'} no photo yet. A placeholder will be shown on the website until you upload one.`}
        confirmLabel="Publish Anyway"
        cancelLabel="Cancel"
        isBusy={bulkLoading}
        onCancel={() => !bulkLoading && setPublishConfirmCount(0)}
        onConfirm={async () => {
          setPublishConfirmCount(0)
          await executeBulkAction('publish')
        }}
        testId="confirm-publish-no-photo-modal"
      />
    </div>
  )
}
