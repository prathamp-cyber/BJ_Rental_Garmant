import React, { useEffect, useRef } from 'react'
import { X, Ruler } from 'lucide-react'

const SIZE_CHART_ROWS = [
  { size: 'XS', chest: '36"', waist: '30"', shoulder: '16.5"', length: '39"' },
  { size: 'S', chest: '38"', waist: '32"', shoulder: '17.0"', length: '40"' },
  { size: 'M', chest: '40"', waist: '34"', shoulder: '17.5"', length: '41"' },
  { size: 'L', chest: '42"', waist: '36"', shoulder: '18.2"', length: '42"' },
  { size: 'XL', chest: '44"', waist: '38"', shoulder: '19.0"', length: '43"' },
  { size: 'XXL', chest: '46"', waist: '40"', shoulder: '19.8"', length: '44"' },
  { size: '3XL', chest: '48"', waist: '42"', shoulder: '20.5"', length: '44.5"' },
]

export default function SizeGuideModal({ open, onClose, categoryName = '' }) {
  const closeBtnRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const raf = requestAnimationFrame(() => closeBtnRef.current?.focus())
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(raf)
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="size-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bg-surface w-full sm:max-w-xl max-h-[90dvh] sm:rounded-2xl rounded-t-2xl border border-sand shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-sand bg-ivory flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-maroon-light text-maroon flex items-center justify-center">
              <Ruler className="w-4 h-4" />
            </div>
            <div>
              <h2 id="size-guide-title" className="font-sans text-lg font-semibold text-ink">
                Size &amp; Fit Guide
              </h2>
              {categoryName && (
                <p className="text-xs text-ink-muted">{categoryName} · Garment Measurements (in inches)</p>
              )}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close size guide"
            className="w-10 h-10 rounded-full bg-surface border border-sand hover:bg-ivory-soft text-ink flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          <div className="overflow-x-auto rounded-xl border border-sand">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-ivory-soft border-b border-sand text-xs uppercase tracking-wider text-ink-muted">
                  <th className="px-3.5 py-2.5 font-bold">Size</th>
                  <th className="px-3.5 py-2.5 font-bold">Chest</th>
                  <th className="px-3.5 py-2.5 font-bold">Waist</th>
                  <th className="px-3.5 py-2.5 font-bold">Shoulder</th>
                  <th className="px-3.5 py-2.5 font-bold">Length</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand/70">
                {SIZE_CHART_ROWS.map((row) => (
                  <tr key={row.size} className="hover:bg-ivory-soft/50">
                    <td className="px-3.5 py-2.5 font-bold text-maroon">{row.size}</td>
                    <td className="px-3.5 py-2.5 text-ink">{row.chest}</td>
                    <td className="px-3.5 py-2.5 text-ink">{row.waist}</td>
                    <td className="px-3.5 py-2.5 text-ink">{row.shoulder}</td>
                    <td className="px-3.5 py-2.5 text-ink">{row.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl bg-ivory border border-sand p-3.5 text-xs text-ink-muted space-y-1.5 leading-relaxed">
            <p className="font-semibold text-ink">How to measure</p>
            <p>
              <strong>Chest:</strong> Measure around the fullest part of your chest, keeping the tape horizontal.
            </p>
            <p>
              <strong>Fitting &amp; Alterations:</strong> Complimentary showroom trial and minor sleeve/waist adjustments are available at our showroom.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
