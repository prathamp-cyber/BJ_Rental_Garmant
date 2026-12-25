import React from 'react'

export function SkeletonBlock({ className = '' }) {
  return <div className={`admin-skeleton rounded-lg ${className}`} aria-hidden="true" />
}

export function CardListSkeleton({ count = 4, heightClass = 'h-24' }) {
  return (
    <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading list">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={`bg-surface rounded-xl border border-beige p-4 sm:p-5 space-y-3 ${heightClass}`}
        >
          <div className="flex items-center justify-between gap-3">
            <SkeletonBlock className="h-5 w-40" />
            <SkeletonBlock className="h-5 w-20 rounded-full" />
          </div>
          <SkeletonBlock className="h-4 w-3/4" />
        </div>
      ))}
    </div>
  )
}

export function GridCardsSkeleton({ count = 8 }) {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6"
      aria-busy="true"
      aria-label="Loading items"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-surface rounded-xl border border-beige overflow-hidden shadow-xs"
        >
          <SkeletonBlock className="aspect-[4/3] w-full rounded-none" />
          <div className="p-4 space-y-2.5">
            <div className="flex justify-between gap-2">
              <SkeletonBlock className="h-4 w-20" />
              <SkeletonBlock className="h-4 w-12" />
            </div>
            <SkeletonBlock className="h-5 w-3/4" />
            <div className="pt-2 border-t border-beige flex justify-between items-center">
              <SkeletonBlock className="h-4 w-20" />
              <SkeletonBlock className="h-7 w-16 rounded-lg" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function TableRowsSkeleton({ rows = 5 }) {
  return (
    <div
      className="bg-surface rounded-xl border border-beige overflow-hidden divide-y divide-beige"
      aria-busy="true"
      aria-label="Loading table"
    >
      <div className="bg-beige/40 px-5 py-3.5 hidden sm:flex items-center justify-between gap-4">
        <SkeletonBlock className="h-3.5 w-32" />
        <SkeletonBlock className="h-3.5 w-24" />
        <SkeletonBlock className="h-3.5 w-28" />
        <SkeletonBlock className="h-3.5 w-20" />
      </div>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SkeletonBlock className="w-10 h-10 rounded-full flex-shrink-0" />
            <div className="space-y-1.5">
              <SkeletonBlock className="h-4 w-36" />
              <SkeletonBlock className="h-3 w-24" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <SkeletonBlock className="h-6 w-20 rounded-full" />
            <SkeletonBlock className="h-8 w-24 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function DetailPageSkeleton() {
  return (
    <div className="space-y-6 max-w-4xl mx-auto" aria-busy="true" aria-label="Loading details">
      <div className="flex items-center justify-between gap-3">
        <SkeletonBlock className="h-5 w-40" />
        <SkeletonBlock className="h-10 w-36 rounded-xl" />
      </div>
      <div className="bg-surface rounded-xl border border-beige p-5 sm:p-8 space-y-6">
        <div className="flex justify-between items-center border-b border-beige pb-4">
          <SkeletonBlock className="h-7 w-52" />
          <SkeletonBlock className="h-5 w-28" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <SkeletonBlock className="aspect-[4/3] w-full rounded-xl" />
          <div className="space-y-3">
            <SkeletonBlock className="h-6 w-3/4" />
            <SkeletonBlock className="h-4 w-1/2" />
            <SkeletonBlock className="h-24 w-full rounded-xl" />
            <SkeletonBlock className="h-10 w-40 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  )
}

export function FormPageSkeleton() {
  return (
    <div className="space-y-6 max-w-4xl" aria-busy="true" aria-label="Loading form">
      <div className="space-y-2">
        <SkeletonBlock className="h-8 w-52" />
        <SkeletonBlock className="h-4 w-80 max-w-full" />
      </div>
      <div className="bg-surface rounded-xl border border-beige p-5 sm:p-8 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SkeletonBlock className="h-12 w-full rounded-xl" />
          <SkeletonBlock className="h-12 w-full rounded-xl" />
          <SkeletonBlock className="h-12 w-full rounded-xl" />
          <SkeletonBlock className="h-12 w-full rounded-xl" />
        </div>
        <SkeletonBlock className="h-28 w-full rounded-xl" />
        <div className="flex justify-end">
          <SkeletonBlock className="h-11 w-40 rounded-xl" />
        </div>
      </div>
    </div>
  )
}
