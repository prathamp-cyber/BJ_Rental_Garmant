import React from 'react'
import { SHOP_CONFIG } from '../../config/shop'

const SIZE_MAP = {
  sm: { cls: 'h-8 w-auto', width: 109, height: 32 },
  md: { cls: 'h-10 w-auto', width: 136, height: 40 },
  header: { cls: 'h-9 sm:h-11 lg:h-12 w-auto max-w-[165px] sm:max-w-[195px]', width: 163, height: 48 },
  footer: { cls: 'h-12 sm:h-14 w-auto max-w-[220px]', width: 190, height: 56 },
  circle: { cls: 'w-16 h-16', width: 64, height: 64 },
  lg: { cls: 'w-24 h-24 sm:w-28 sm:h-28', width: 112, height: 112 },
  login: { cls: 'w-28 h-28 sm:w-32 sm:h-32', width: 128, height: 128 },
  monogram: { cls: 'h-7 w-auto max-w-[36px]', width: 36, height: 28 },
}

export default function BrandLogo({
  size = 'header',
  variant = 'horizontal',
  className = '',
  name,
}) {
  const cfg = SIZE_MAP[size] || SIZE_MAP.header
  const label = name || SHOP_CONFIG.name
  const logos = SHOP_CONFIG.logos || {}

  let src = logos.horizontal
  if (variant === 'horizontal-dark' || variant === 'dark') {
    src = logos.horizontalDark
  } else if (variant === 'circle') {
    src = logos.circle
  } else if (variant === 'monogram') {
    src = logos.monogram
  }

  return (
    <img
      src={src}
      width={cfg.width}
      height={cfg.height}
      alt={`${label} logo`}
      loading="eager"
      decoding="sync"
      className={`${cfg.cls} object-contain flex-shrink-0 transition-[opacity,transform] duration-200 ${className}`}
    />
  )
}
