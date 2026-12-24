const RELOAD_STORAGE_KEY = 'bj_chunk_reload_ts'
const RELOAD_COOLDOWN_MS = 30_000

const CHUNK_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'unable to preload css',
  'loading chunk',
  'loading css chunk',
  'expected a javascript-or-wasm module script',
  'mime type of',
]

export function isChunkLoadError(err) {
  if (!err) return false
  if (err.name === 'ChunkLoadError') return true
  const msg = String(err.message || err).toLowerCase()
  return CHUNK_ERROR_PATTERNS.some((pattern) => msg.includes(pattern))
}

export function recoverFromChunkError() {
  if (typeof window === 'undefined') return false

  try {
    const raw = window.sessionStorage?.getItem(RELOAD_STORAGE_KEY)
    const lastTs = raw ? Number(raw) : 0
    const now = Date.now()
    if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < RELOAD_COOLDOWN_MS) {
      return false
    }
    window.sessionStorage?.setItem(RELOAD_STORAGE_KEY, String(now))
  } catch {
    // If sessionStorage is blocked, do not force an unguarded reload loop
    return false
  }

  window.location.reload()
  return true
}

let preloadListenerAttached = false

export function setupVitePreloadRecovery() {
  if (typeof window === 'undefined' || preloadListenerAttached) return
  preloadListenerAttached = true

  window.addEventListener('vite:preloadError', (event) => {
    const didReload = recoverFromChunkError()
    if (didReload && event && typeof event.preventDefault === 'function') {
      event.preventDefault()
    }
  })
}

export function lazyWithRetry(importer, { retryDelayMs = 350 } = {}) {
  return function retryImport() {
    return importer().catch((firstErr) => {
      if (!isChunkLoadError(firstErr)) {
        throw firstErr
      }
      return new Promise((resolve) => setTimeout(resolve, retryDelayMs))
        .then(() => importer())
        .catch((secondErr) => {
          if (isChunkLoadError(secondErr)) {
            const reloaded = recoverFromChunkError()
            if (reloaded) {
              return new Promise(() => {})
            }
          }
          throw secondErr
        })
    })
  }
}
