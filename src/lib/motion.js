import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Subscribe to the user's `prefers-reduced-motion: reduce` preference.
 */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mq.matches)
    const onChange = (e) => setReduced(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  return reduced
}

/**
 * Manages mount + CSS transition state for drawers, modals, and lightboxes
 * so exit animations complete before the element unmounts.
 */
export function useAnimatedPresence(open, exitDurationMs = 240) {
  const reducedMotion = usePrefersReducedMotion()
  const [shouldRender, setShouldRender] = useState(Boolean(open))
  const [isVisible, setIsVisible] = useState(Boolean(open))

  useEffect(() => {
    let raf1 = 0
    let raf2 = 0
    let timer = 0

    if (open) {
      setShouldRender(true)
      if (reducedMotion) {
        setIsVisible(true)
      } else {
        raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(() => {
            setIsVisible(true)
          })
        })
      }
    } else {
      setIsVisible(false)
      const wait = reducedMotion ? 0 : exitDurationMs
      if (wait === 0) {
        setShouldRender(false)
      } else {
        timer = window.setTimeout(() => {
          setShouldRender(false)
        }, wait)
      }
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1)
      if (raf2) cancelAnimationFrame(raf2)
      if (timer) clearTimeout(timer)
    }
  }, [open, exitDurationMs, reducedMotion])

  return { shouldRender, isVisible }
}

/**
 * Compute staggered delay in ms capped so a card group completes cleanly.
 */
export function getStaggerDelayMs(index, stepMs = 55, maxMs = 400) {
  if (!Number.isFinite(index) || index <= 0) return 0
  return Math.min(index * stepMs, maxMs)
}

/**
 * One-shot IntersectionObserver hook attached via ref callback so late-mounted nodes
 * are always observed, with an ~800ms safety fallback so content never stays stuck hidden.
 */
export function useScrollReveal({ immediate = false, threshold = 0.05 } = {}) {
  const [node, setNode] = useState(null)
  const reducedMotion = usePrefersReducedMotion()
  const [revealed, setRevealed] = useState(() => {
    if (immediate) return true
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return true
    }
    return false
  })

  const setRef = useCallback((el) => {
    setNode(el)
  }, [])

  useEffect(() => {
    if (revealed || reducedMotion || immediate) {
      if (!revealed) setRevealed(true)
      return undefined
    }
    if (!node || typeof IntersectionObserver === 'undefined') {
      return undefined
    }

    const rect = node.getBoundingClientRect()
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800
    if (rect.top <= viewportHeight * 0.96) {
      setRevealed(true)
      return undefined
    }

    let settled = false
    const revealNow = () => {
      if (settled) return
      settled = true
      setRevealed(true)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top <= viewportHeight) {
            revealNow()
            observer.disconnect()
            break
          }
        }
      },
      { threshold, rootMargin: '0px 0px 40px 0px' }
    )

    observer.observe(node)
    const fallbackTimer = window.setTimeout(() => {
      revealNow()
      observer.disconnect()
    }, 800)

    return () => {
      observer.disconnect()
      window.clearTimeout(fallbackTimer)
    }
  }, [node, revealed, reducedMotion, immediate, threshold])

  const revealProps = reducedMotion
    ? { ref: setRef }
    : {
        ref: setRef,
        'data-reveal': 'true',
        'data-revealed': revealed ? 'true' : 'false',
      }

  return { ref: setRef, revealed, revealProps }
}
