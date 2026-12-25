import React, { useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '../../lib/motion'

/**
 * Animates a numeric KPI value from 0 -> target once on first load (`ready = true`),
 * then renders subsequent updates immediately without re-counting from zero.
 */
export default function CountUpNumber({
  value = 0,
  ready = true,
  durationMs = 500,
  format = (n) => String(n),
}) {
  const reducedMotion = usePrefersReducedMotion()
  const numericTarget = Number.isFinite(Number(value)) ? Number(value) : 0
  const [displayValue, setDisplayValue] = useState(() =>
    ready ? numericTarget : 0
  )
  const hasAnimatedRef = useRef(false)
  const rafRef = useRef(0)

  useEffect(() => {
    if (!ready) return undefined

    if (reducedMotion || hasAnimatedRef.current || numericTarget <= 0) {
      hasAnimatedRef.current = true
      setDisplayValue(numericTarget)
      return undefined
    }

    hasAnimatedRef.current = true
    const startTime = performance.now()
    const target = numericTarget

    const step = (now) => {
      const elapsed = now - startTime
      const t = Math.min(1, elapsed / durationMs)
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplayValue(Math.round(target * eased))
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step)
      } else {
        setDisplayValue(target)
      }
    }

    rafRef.current = requestAnimationFrame(step)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [ready, numericTarget, durationMs, reducedMotion])

  return <>{format(displayValue)}</>
}
