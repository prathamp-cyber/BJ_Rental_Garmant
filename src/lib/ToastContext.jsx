import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import ToastViewport from '../components/ui/ToastViewport'

const ToastContext = createContext(null)

const DEFAULT_DURATION_MS = {
  success: 3500,
  info: 3500,
  warning: 4000,
  error: 4000,
}

const EXIT_ANIMATION_MS = 200
const MAX_TOASTS = 5

function nextToastId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const dismissTimersRef = useRef(new Map())
  const exitTimersRef = useRef(new Map())

  const clearTimersForId = useCallback((id) => {
    const dismissTimer = dismissTimersRef.current.get(id)
    if (dismissTimer) {
      clearTimeout(dismissTimer)
      dismissTimersRef.current.delete(id)
    }
    const exitTimer = exitTimersRef.current.get(id)
    if (exitTimer) {
      clearTimeout(exitTimer)
      exitTimersRef.current.delete(id)
    }
  }, [])

  const removeToastImmediately = useCallback(
    (id) => {
      clearTimersForId(id)
      setToasts((prev) => prev.filter((item) => item.id !== id))
    },
    [clearTimersForId]
  )

  const dismiss = useCallback(
    (id) => {
      if (!id) return
      const dismissTimer = dismissTimersRef.current.get(id)
      if (dismissTimer) {
        clearTimeout(dismissTimer)
        dismissTimersRef.current.delete(id)
      }
      if (exitTimersRef.current.has(id)) return

      setToasts((prev) =>
        prev.map((item) => (item.id === id ? { ...item, exiting: true } : item))
      )

      const exitTimer = setTimeout(() => {
        exitTimersRef.current.delete(id)
        setToasts((prev) => prev.filter((item) => item.id !== id))
      }, EXIT_ANIMATION_MS)
      exitTimersRef.current.set(id, exitTimer)
    },
    []
  )

  const show = useCallback(
    ({ type = 'info', title = '', message, duration } = {}) => {
      const cleanMessage = typeof message === 'string' ? message.trim() : ''
      if (!cleanMessage) return null

      const normalizedType = ['success', 'error', 'warning', 'info'].includes(type)
        ? type
        : 'info'
      const autoDuration =
        typeof duration === 'number' && duration >= 0
          ? duration
          : DEFAULT_DURATION_MS[normalizedType]

      const id = nextToastId()

      setToasts((prev) => {
        const next = [
          ...prev,
          {
            id,
            type: normalizedType,
            title: title ? String(title).trim() : '',
            message: cleanMessage,
            exiting: false,
          },
        ]
        if (next.length > MAX_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_TOASTS)
          evicted.forEach((item) => clearTimersForId(item.id))
          return next.slice(-MAX_TOASTS)
        }
        return next
      })

      if (autoDuration > 0) {
        const timer = setTimeout(() => {
          dismissTimersRef.current.delete(id)
          dismiss(id)
        }, autoDuration)
        dismissTimersRef.current.set(id, timer)
      }

      return id
    },
    [clearTimersForId, dismiss]
  )

  const clear = useCallback(() => {
    for (const timer of dismissTimersRef.current.values()) {
      clearTimeout(timer)
    }
    for (const timer of exitTimersRef.current.values()) {
      clearTimeout(timer)
    }
    dismissTimersRef.current.clear()
    exitTimersRef.current.clear()
    setToasts([])
  }, [])

  useEffect(() => {
    return () => {
      for (const timer of dismissTimersRef.current.values()) {
        clearTimeout(timer)
      }
      for (const timer of exitTimersRef.current.values()) {
        clearTimeout(timer)
      }
      dismissTimersRef.current.clear()
      exitTimersRef.current.clear()
    }
  }, [])

  const api = useMemo(
    () => ({
      show,
      dismiss,
      remove: removeToastImmediately,
      clear,
      success: (message, options = {}) => show({ ...options, type: 'success', message }),
      error: (message, options = {}) => show({ ...options, type: 'error', message }),
      warning: (message, options = {}) => show({ ...options, type: 'warning', message }),
      info: (message, options = {}) => show({ ...options, type: 'info', message }),
    }),
    [show, dismiss, removeToastImmediately, clear]
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return ctx
}
