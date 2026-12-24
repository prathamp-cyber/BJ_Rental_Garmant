import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Filter, X } from 'lucide-react'

export default function ListFilterHeader({
  filterLabel = '',
  onClearFilter,
  backTo = '/admin/dashboard',
  backLabel = 'Back to Dashboard',
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <Link
        to={backTo}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-maroon transition-colors min-h-[36px] px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon rounded-lg"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{backLabel}</span>
      </Link>

      {filterLabel && (
        <div
          data-testid="active-filter-chip"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-maroon-light border border-maroon-border text-xs font-semibold text-maroon"
        >
          <Filter className="w-3 h-3" />
          <span>Filtered: {filterLabel}</span>
          {onClearFilter && (
            <button
              type="button"
              onClick={onClearFilter}
              className="inline-flex items-center gap-1 ml-1 px-2 py-0.5 rounded-full bg-surface hover:bg-maroon hover:text-white text-maroon border border-maroon-border/60 text-[11px] font-bold transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Clear filter</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
