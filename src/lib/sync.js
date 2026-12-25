import { useEffect, useRef } from 'react'

const SYNC_EVENT = 'bj:data-changed'
const SYNC_CHANNEL = 'bj-rental-sync'

let sharedChannel = null

function getSyncChannel() {
  if (typeof BroadcastChannel === 'undefined') return null
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(SYNC_CHANNEL)
    } catch {
      return null
    }
  }
  return sharedChannel
}

/**
 * Broadcasts a domain mutation event across the current window and sibling browser tabs.
 */
export function emitDataSync(detail = { source: 'admin', domain: 'all' }) {
  const payload = {
    source: detail?.source || 'admin',
    domain: detail?.domain || 'all',
    ts: Date.now(),
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: payload }))
  }
  try {
    getSyncChannel()?.postMessage(payload)
  } catch {
    // Ignore BroadcastChannel errors on restricted browsers
  }
}

/**
 * Subscribes to same-tab CustomEvent and cross-tab BroadcastChannel sync events.
 */
export function subscribeDataSync(handler) {
  if (typeof window === 'undefined' || typeof handler !== 'function') {
    return () => {}
  }

  const onWindowEvent = (event) => {
    handler(event?.detail || { domain: 'all', ts: Date.now() })
  }

  const ch = getSyncChannel()
  const onChannelMessage = (event) => {
    handler(event?.data || { domain: 'all', ts: Date.now() })
  }

  window.addEventListener(SYNC_EVENT, onWindowEvent)
  ch?.addEventListener('message', onChannelMessage)

  return () => {
    window.removeEventListener(SYNC_EVENT, onWindowEvent)
    ch?.removeEventListener('message', onChannelMessage)
  }
}

/**
 * Shared React hook that keeps admin screens synchronized without manual reloads:
 * - Refetches when window regains focus or becomes visible.
 * - Refetches whenever a cross-screen or cross-tab mutation sync event fires.
 * - Pauses automatically while an edit form or confirmation modal is open (`pause: true`).
 */
export function useFocusAndSyncRefresh(
  refreshFn,
  { enabled = true, pause = false, focusThrottleMs = 450 } = {}
) {
  const refreshRef = useRef(refreshFn)
  const pauseRef = useRef(pause)
  const lastRunRef = useRef(0)

  refreshRef.current = refreshFn
  pauseRef.current = pause

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined

    const triggerRefresh = (force = false) => {
      if (pauseRef.current) return
      const now = Date.now()
      if (!force && now - lastRunRef.current < focusThrottleMs) return
      lastRunRef.current = now
      refreshRef.current?.()
    }

    const onFocus = () => {
      triggerRefresh(false)
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh(false)
      }
    }

    const unsubscribeSync = subscribeDataSync(() => {
      triggerRefresh(true)
    })

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      unsubscribeSync()
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, focusThrottleMs])
}
