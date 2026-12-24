import React from 'react'
import { getStaggerDelayMs, useScrollReveal } from '../../lib/motion'

/**
 * Scroll-reveal wrapper using IntersectionObserver once per element.
 * Keeps content visible if JS fails and reveals above-the-fold items immediately.
 */
export default function Reveal({
  as: Tag = 'div',
  index = 0,
  stepMs = 60,
  maxDelayMs = 400,
  immediate = false,
  className = '',
  style,
  children,
  ...rest
}) {
  const { revealProps } = useScrollReveal({ immediate })
  const delayMs = getStaggerDelayMs(index, stepMs, maxDelayMs)

  return (
    <Tag
      {...revealProps}
      {...rest}
      className={className}
      style={
        delayMs > 0
          ? { '--reveal-delay': `${delayMs}ms`, ...style }
          : style
      }
    >
      {children}
    </Tag>
  )
}
