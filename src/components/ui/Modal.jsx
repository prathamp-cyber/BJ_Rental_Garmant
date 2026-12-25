import React, { useEffect, useRef } from 'react'
import { useAnimatedPresence } from '../../lib/motion'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function getFocusableElements(container) {
  if (!container) return []
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0
  )
}

/**
 * Shared accessible modal container:
 * - Centered scale+fade pop on desktop, slide-up bottom sheet on mobile (~200ms)
 * - Matching 200ms exit transition before unmount
 * - Focus trap (Tab / Shift+Tab), initial focus & restore focus on close
 * - Escape key & backdrop click handling (respecting `preventClose`)
 */
export default function Modal({
  open,
  onClose,
  preventClose = false,
  ariaLabel,
  ariaLabelledBy,
  initialFocusRef,
  maxWidthClass = 'max-w-md',
  panelClassName = 'bg-surface border-beige',
  backdropClassName = '',
  zIndexClass = 'z-[105]',
  showMobileHandle = true,
  testId,
  children,
}) {
  const { shouldRender, isVisible } = useAnimatedPresence(open, 200)
  const panelRef = useRef(null)
  const previousFocusRef = useRef(null)
  const onCloseRef = useRef(onClose)
  const preventCloseRef = useRef(preventClose)

  onCloseRef.current = onClose
  preventCloseRef.current = preventClose

  useEffect(() => {
    if (!shouldRender) return undefined

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusTimer = window.setTimeout(() => {
      const target = initialFocusRef?.current
      if (target && typeof target.focus === 'function') {
        target.focus({ preventScroll: true })
        return
      }
      const focusables = getFocusableElements(panelRef.current)
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true })
      } else {
        panelRef.current?.focus({ preventScroll: true })
      }
    }, 20)

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (!preventCloseRef.current) {
          e.preventDefault()
          e.stopPropagation()
          onCloseRef.current?.()
        }
        return
      }

      if (e.key === 'Tab' && panelRef.current) {
        const focusables = getFocusableElements(panelRef.current)
        if (focusables.length === 0) {
          e.preventDefault()
          panelRef.current.focus()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        const active = document.activeElement

        if (!panelRef.current.contains(active)) {
          e.preventDefault()
          first.focus()
        } else if (e.shiftKey && (active === first || active === panelRef.current)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && active === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = prevOverflow
      if (
        previousFocusRef.current &&
        typeof previousFocusRef.current.focus === 'function' &&
        document.contains(previousFocusRef.current)
      ) {
        previousFocusRef.current.focus({ preventScroll: true })
      }
    }
  }, [shouldRender, initialFocusRef])

  if (!shouldRender) return null

  return (
    <div
      className={`admin-modal-backdrop fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center p-0 sm:p-4 bg-ink/60 backdrop-blur-sm overflow-y-auto overscroll-contain ${
        isVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      } ${backdropClassName}`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-testid={testId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !preventClose) {
          onClose?.()
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`admin-modal-panel w-full ${maxWidthClass} rounded-t-2xl sm:rounded-2xl border shadow-2xl overflow-hidden max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto sm:my-auto focus:outline-none ${panelClassName} ${
          isVisible
            ? 'opacity-100 translate-y-0 sm:scale-100'
            : 'opacity-0 translate-y-6 sm:translate-y-2 sm:scale-95'
        }`}
      >
        {showMobileHandle && (
          <div className="no-print sm:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-tan/50" />
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
