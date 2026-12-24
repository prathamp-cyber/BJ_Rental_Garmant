import React from 'react'
import { Info } from 'lucide-react'
import { IMAGE_GUIDELINES } from '../../config/imageGuidelines'

/**
 * Minimal muted helper line below admin image upload inputs + optional selected image metadata.
 */
export default function ImageUploadHint({ placement = 'product', meta = null }) {
  const spec = IMAGE_GUIDELINES[placement] || IMAGE_GUIDELINES.product

  return (
    <div className="mt-1.5 space-y-1">
      <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
        <span>
          Recommended: {spec.recommended} · {spec.ratio} ratio · {spec.formats}
        </span>
        {spec.note && (
          <span title={spec.note} aria-label={spec.note} className="inline-flex text-ink-muted/80">
            <Info className="w-3.5 h-3.5" />
          </span>
        )}
      </p>

      {meta && meta.width && meta.height && (
        <div className="text-[11px] leading-snug">
          <span className="text-ink font-medium">{meta.filename}</span>
          <span className="text-ink-muted">
            {' '}
            · {meta.width} × {meta.height} px · {meta.sizeLabel} · {meta.ratioLabel}
          </span>
          {meta.matchesRecommendation ? (
            <span className="ml-1.5 text-emerald-700 font-medium">· Matches recommendation</span>
          ) : (
            meta.warning && (
              <p className="text-amber-700 mt-0.5">{meta.warning}</p>
            )
          )}
        </div>
      )}
    </div>
  )
}
