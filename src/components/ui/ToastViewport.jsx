import React from 'react'
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react'
import AnimatedTick from './AnimatedTick'

const TOAST_STYLES = {
  success: {
    container: 'border-tan bg-surface text-ink',
    accent: 'bg-brown',
    iconWrap: 'bg-cream text-brown border-tan',
    titleText: 'text-ink',
    Icon: CheckCircle2,
    role: 'status',
    ariaLive: 'polite',
  },
  error: {
    container: 'border-brown bg-surface text-ink',
    accent: 'bg-ink',
    iconWrap: 'bg-beige text-ink border-tan',
    titleText: 'text-ink',
    Icon: AlertCircle,
    role: 'alert',
    ariaLive: 'assertive',
  },
  warning: {
    container: 'border-tan bg-surface text-ink',
    accent: 'bg-tan',
    iconWrap: 'bg-beige text-ink border-tan',
    titleText: 'text-ink',
    Icon: AlertTriangle,
    role: 'alert',
    ariaLive: 'assertive',
  },
  info: {
    container: 'border-tan bg-surface text-ink',
    accent: 'bg-brown',
    iconWrap: 'bg-cream text-brown border-tan',
    titleText: 'text-ink',
    Icon: Info,
    role: 'status',
    ariaLive: 'polite',
  },
}

export default function ToastViewport({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null

  return (
    <div
      data-testid="toast-viewport"
      aria-label="Notifications"
      className="fixed z-[110] pointer-events-none top-[max(0.75rem,env(safe-area-inset-top))] inset-x-3 sm:inset-x-auto sm:top-4 sm:right-4 sm:w-full sm:max-w-sm flex flex-col gap-2.5"
    >
      {toasts.map((item) => {
        const style = TOAST_STYLES[item.type] || TOAST_STYLES.info
        const { Icon } = style

        return (
          <div
            key={item.id}
            role={style.role}
            aria-live={style.ariaLive}
            data-testid={`toast-${item.type}`}
            data-toast-id={item.id}
            className={`pointer-events-auto relative overflow-hidden rounded-xl border shadow-[0_12px_30px_-10px_rgba(43,29,20,0.18)] ${style.container} ${
              item.exiting ? 'toast-exit' : 'toast-enter'
            }`}
          >
            <span
              className={`absolute left-0 top-0 bottom-0 w-1 ${style.accent}`}
              aria-hidden="true"
            />
            <div className="flex items-start gap-3 pl-3.5 pr-2 py-3">
              <div
                className={`w-8 h-8 rounded-lg border flex items-center justify-center flex-shrink-0 mt-0.5 ${style.iconWrap}`}
              >
                {item.type === 'success' ? (
                  <AnimatedTick size={18} />
                ) : (
                  <Icon className="w-4 h-4" />
                )}
              </div>
              <div className="flex-1 min-w-0 py-0.5">
                {item.title && (
                  <p className={`text-xs font-bold leading-snug ${style.titleText}`}>
                    {item.title}
                  </p>
                )}
                <p className="text-xs sm:text-sm font-medium text-ink leading-snug break-words">
                  {item.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                aria-label="Dismiss notification"
                className="min-w-[36px] min-h-[36px] -mr-0.5 -mt-0.5 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-beige/40 transition-colors flex-shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
