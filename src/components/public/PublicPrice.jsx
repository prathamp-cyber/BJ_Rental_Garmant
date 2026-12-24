import React from 'react'

/**
 * Single conditional price renderer for the public storefront.
 * Renders nothing (zero money values or currency symbols) unless showPrices is true.
 */
export default function PublicPrice({
  showPrices = false,
  prices = null,
  mode = 'buy',
  variant = 'card',
  className = '',
}) {
  if (!showPrices || !prices) return null

  const buyRawNum =
    prices.buy !== null && prices.buy !== undefined && Number(prices.buy) > 0
      ? Number(prices.buy)
      : null
  const buyDiscount =
    prices.buy_discount !== null && prices.buy_discount !== undefined && Number(prices.buy_discount) > 0
      ? Number(prices.buy_discount)
      : 0
  const buyNum =
    buyRawNum !== null && buyDiscount > 0 && buyDiscount < buyRawNum
      ? buyRawNum - buyDiscount
      : buyRawNum
  const rentNum =
    prices.rent !== null && prices.rent !== undefined && Number(prices.rent) > 0
      ? Number(prices.rent)
      : null

  const formatAmount = (amount) =>
    `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`

  let label = ''
  let valueText = ''
  let isMissing = false

  if (mode === 'rent') {
    label = variant === 'panel' ? 'Rent price' : 'Rent'
    if (rentNum !== null) {
      valueText = formatAmount(rentNum)
    } else {
      valueText = 'Price on enquiry'
      isMissing = true
    }
  } else if (mode === 'buy') {
    label = variant === 'panel' ? 'Buy price' : 'Buy'
    if (buyNum !== null) {
      valueText = formatAmount(buyNum)
    } else {
      valueText = 'Price on enquiry'
      isMissing = true
    }
  } else {
    // mode === 'all'
    if (buyNum !== null && rentNum !== null) {
      label = 'Buy / Rent'
      valueText = `${formatAmount(buyNum)} / ${formatAmount(rentNum)}`
    } else if (buyNum !== null) {
      label = 'Buy'
      valueText = formatAmount(buyNum)
    } else if (rentNum !== null) {
      label = 'Rent'
      valueText = formatAmount(rentNum)
    } else {
      label = ''
      valueText = 'Price on enquiry'
      isMissing = true
    }
  }

  if (variant === 'panel') {
    return (
      <div className={`min-h-[2.75rem] flex items-baseline gap-2.5 overflow-hidden ${className}`}>
        {label && (
          <span className="text-xs font-semibold text-ink-muted flex-shrink-0">
            {label}
          </span>
        )}
        <span
          key={`${mode}:${valueText}`}
          className={`price-digit-roll font-sans font-bold ${
            isMissing ? 'text-base sm:text-lg text-ink-muted' : 'text-2xl sm:text-3xl text-maroon'
          }`}
        >
          {valueText}
        </span>
      </div>
    )
  }

  return (
    <div className={`min-h-[1.35rem] flex items-center gap-1.5 overflow-hidden ${className}`}>
      {label && !isMissing && (
        <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted flex-shrink-0">
          {label}
        </span>
      )}
      <span
        key={`${mode}:${valueText}`}
        className={`price-digit-roll truncate ${
          isMissing ? 'text-[11px] font-medium text-ink-muted' : 'text-xs sm:text-sm font-bold text-ink'
        }`}
      >
        {valueText}
      </span>
    </div>
  )
}
