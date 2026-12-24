import React, { useEffect, useRef, useState } from 'react'
import { buildSrcSet, imageUrl } from '../../lib/imageUrl'
import { usePrefersReducedMotion } from '../../lib/motion'

export default function OptimizedImage({
  src,
  alt = '',
  widths = null,
  sizes = undefined,
  priority = false,
  className = '',
  fallback = null,
}) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(priority)
  const imgRef = useRef(null)
  const reducedMotion = usePrefersReducedMotion()

  useEffect(() => {
    setFailed(false)
    if (priority) {
      setLoaded(true)
      return
    }
    if (imgRef.current?.complete && imgRef.current?.naturalWidth > 0) {
      setLoaded(true)
    } else {
      setLoaded(false)
    }
  }, [src, priority])

  if (!src || failed) {
    return fallback
  }

  const originalSrc = imageUrl(src)
  const responsiveSrcSet = Array.isArray(widths) && widths.length > 0 ? buildSrcSet(originalSrc, widths) : undefined

  return (
    <span className="relative block w-full h-full overflow-hidden bg-maroon-deep/15">
      <img
        ref={imgRef}
        src={originalSrc}
        srcSet={responsiveSrcSet}
        sizes={responsiveSrcSet ? sizes : undefined}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        {...(priority ? { fetchpriority: 'high' } : {})}
        decoding={priority ? 'sync' : 'async'}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`${className} relative z-[1] ${
          priority || reducedMotion
            ? 'opacity-100'
            : `transition-opacity duration-[350ms] ease-[cubic-bezier(.22,.61,.36,1)] ${
                loaded ? 'opacity-100' : 'opacity-0'
              }`
        }`}
      />
    </span>
  )
}
