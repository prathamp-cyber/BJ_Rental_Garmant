import React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export default function Pagination({
  currentPage = 1,
  totalPages = 1,
  totalItems = 0,
  pageSize = 24,
  onPageChange,
  loading = false,
}) {
  if (totalItems === 0 || totalPages <= 1) {
    if (totalItems > 0) {
      return (
        <div className="flex items-center justify-between border border-sand bg-surface px-4 py-3 sm:px-6 rounded-xl shadow-sm text-xs sm:text-sm text-ink-muted">
          <span>
            Showing <strong className="font-semibold text-ink">1</strong> to{' '}
            <strong className="font-semibold text-ink">{totalItems}</strong> of{' '}
            <strong className="font-semibold text-ink">{totalItems}</strong> results
          </span>
        </div>
      )
    }
    return null
  }

  const startItem = (currentPage - 1) * pageSize + 1
  const endItem = Math.min(currentPage * pageSize, totalItems)

  const getPageNumbers = () => {
    const pages = []
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i)
    } else {
      if (currentPage <= 4) {
        pages.push(1, 2, 3, 4, 5, '...', totalPages)
      } else if (currentPage >= totalPages - 3) {
        pages.push(1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages)
      } else {
        pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages)
      }
    }
    return pages
  }

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border border-sand bg-surface px-4 py-3 sm:px-6 rounded-xl shadow-sm">
      {/* Items counter summary */}
      <div className="text-xs sm:text-sm text-ink-muted text-center sm:text-left">
        Showing <strong className="font-semibold text-ink">{startItem}</strong> to{' '}
        <strong className="font-semibold text-ink">{endItem}</strong> of{' '}
        <strong className="font-semibold text-ink">{totalItems}</strong> results
      </div>

      {/* Pagination controls */}
      <div className="flex items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-end">
        {/* Previous Button */}
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1 || loading}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-ink bg-surface border border-sand rounded-xl hover:bg-ivory-soft disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          aria-label="Previous Page"
        >
          <ChevronLeft className="w-4 h-4 mr-1" />
          Prev
        </button>

        {/* Mobile Current Page Indicator */}
        <span className="flex sm:hidden text-xs font-semibold text-ink bg-ivory-soft px-3 py-2 rounded-lg border border-sand">
          Page {currentPage} of {totalPages}
        </span>

        {/* Desktop Numbered Page Buttons */}
        <div className="hidden sm:flex items-center gap-1">
          {getPageNumbers().map((page, idx) =>
            page === '...' ? (
              <span key={`ellipsis-${idx}`} className="px-2 py-1 text-ink-muted text-sm">
                ...
              </span>
            ) : (
              <button
                key={page}
                onClick={() => onPageChange(page)}
                disabled={loading}
                className={`min-h-[44px] min-w-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-colors cursor-pointer ${
                  currentPage === page
                    ? 'bg-maroon text-white shadow-sm'
                    : 'text-ink bg-surface hover:bg-ivory-soft border border-sand'
                }`}
              >
                {page}
              </button>
            )
          )}
        </div>

        {/* Next Button */}
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages || loading}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-ink bg-surface border border-sand rounded-xl hover:bg-ivory-soft disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          aria-label="Next Page"
        >
          Next
          <ChevronRight className="w-4 h-4 ml-1" />
        </button>
      </div>
    </div>
  )
}
