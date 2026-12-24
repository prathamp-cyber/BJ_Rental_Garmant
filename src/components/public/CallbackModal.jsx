import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import CallbackForm from './CallbackForm'
import { useAnimatedPresence } from '../../lib/motion'

export default function CallbackModal({ open, onClose, pieceSlug, pieceName, intent = null }) {
  const dialogRef = useRef(null)
  const previousFocusRef = useRef(null)
  const { shouldRender, isVisible } = useAnimatedPresence(open, 240)

  useEffect(() => {
    if (!open) return undefined
    previousFocusRef.current = document.activeElement
    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key === 'Tab') {
        const focusables = dialogRef.current?.querySelectorAll(
          'button:not(:disabled), [href], input:not([type="hidden"]):not([tabindex="-1"]):not(:disabled), textarea:not(:disabled), select:not(:disabled)'
        )
        if (!focusables?.length) return
        const list = Array.from(focusables)
        const first = list[0]
        const last = list[list.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = prevBodyOverflow
      document.documentElement.style.overflow = prevHtmlOverflow
      previousFocusRef.current?.focus?.()
    }
  }, [open, onClose])

  useEffect(() => {
    if (!open || !shouldRender) return undefined
    const raf = requestAnimationFrame(() => {
      const container = dialogRef.current
      if (!container) return
      const firstInput = container.querySelector(
        'input:not([type="hidden"]):not([tabindex="-1"]):not(:disabled), textarea:not(:disabled), select:not(:disabled)'
      )
      if (firstInput) {
        firstInput.focus()
        return
      }
      const firstFocusable = container.querySelector(
        'button:not(:disabled), [href], input:not([type="hidden"]):not([tabindex="-1"]), textarea, select'
      )
      firstFocusable?.focus()
    })
    return () => cancelAnimationFrame(raf)
  }, [open, shouldRender])

  if (!shouldRender || typeof document === 'undefined') return null

  const modalContent = (
    <div
      className={`overlay-backdrop fixed inset-0 z-[70] flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] bg-ink/60 backdrop-blur-xs overflow-hidden overscroll-contain ${
        isVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="callback-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={`overlay-panel w-full max-w-md max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex flex-col overflow-hidden bg-ivory rounded-2xl border border-gold/40 shadow-2xl ${
          isVisible
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 translate-y-3 scale-[0.98]'
        }`}
      >
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-sand px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold-dark">
              {intent === 'buy'
                ? 'Purchase Enquiry'
                : intent === 'rent'
                  ? 'Rental Enquiry'
                  : 'Boutique Styling Assistance'}
            </p>
            <h2 id="callback-modal-title" className="font-display text-2xl font-bold text-ink">
              {intent === 'buy'
                ? 'Enquire to Buy'
                : intent === 'rent'
                  ? 'Enquire to Rent'
                  : 'Request a Callback'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="btn-interactive shrink-0 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-ink-muted hover:text-maroon hover:bg-maroon-light cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-4 pb-5 sm:px-6 sm:pb-6"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <CallbackForm pieceSlug={pieceSlug} pieceName={pieceName} intent={intent} />
        </div>
      </div>
    </div>
  )

  return createPortal(modalContent, document.body)
}
