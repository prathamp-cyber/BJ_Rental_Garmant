export const JSON_TIMEOUT_MS = 15000
export const UPLOAD_SIGN_TIMEOUT_MS = 30000
export const UPLOAD_TIMEOUT_MS = 180000

export class ApiError extends Error {
  constructor({ status = 0, requestId = null, kind = 'http', message = 'Something went wrong', payload = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.requestId = requestId
    this.kind = kind
    this.payload = payload
  }
}

export function isAbortError(err) {
  if (!err) return false
  return err.name === 'AbortError' || err.code === 'ABORT_ERR' || err.kind === 'abort'
}

export function formatErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback
  if (err instanceof ApiError) return err.message
  const msg = typeof err.message === 'string' ? err.message.trim() : ''
  if (!msg || /<!doctype|<html|syntaxerror|typeerror:|failed to fetch|networkerror|load failed/i.test(msg)) {
    return fallback
  }
  return msg
}

function createAbortError() {
  const err = new Error('The request was cancelled.')
  err.name = 'AbortError'
  return err
}

function isOfflineNow() {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

function sanitizeServerMessage(raw, status) {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (/<!doctype|<html|^\s*</i.test(trimmed)) return ''
  if (trimmed.length > 260 && /stack|at\s+\S+\s+\(/i.test(trimmed)) return ''
  if (status >= 500) return ''
  return trimmed
}

function waitWithSignal(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }
    const timer = setTimeout(() => {
      cleanup()
      resolve()
    }, ms)
    function onAbort() {
      clearTimeout(timer)
      cleanup()
      reject(createAbortError())
    }
    function cleanup() {
      signal?.removeEventListener('abort', onAbort)
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function executeAttempt(url, fetchOptions, timeoutMs, externalSignal) {
  if (externalSignal?.aborted) {
    throw createAbortError()
  }

  if (isOfflineNow()) {
    throw new ApiError({
      status: 0,
      requestId: null,
      kind: 'offline',
      message: 'You appear to be offline. Please check your connection and try again.',
    })
  }

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const onExternalAbort = () => controller.abort()
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true })

  let res
  try {
    res = await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    })
  } catch (err) {
    if (externalSignal?.aborted && !timedOut) {
      throw createAbortError()
    }
    if (timedOut || err?.name === 'TimeoutError') {
      throw new ApiError({
        status: 0,
        requestId: null,
        kind: 'timeout',
        message: 'This is taking too long. Please try again.',
      })
    }
    if (isOfflineNow()) {
      throw new ApiError({
        status: 0,
        requestId: null,
        kind: 'offline',
        message: 'You appear to be offline. Please check your connection and try again.',
      })
    }
    throw new ApiError({
      status: 0,
      requestId: null,
      kind: 'network',
      message: 'Unable to reach the server. Please check your connection and try again.',
    })
  } finally {
    clearTimeout(timer)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }

  const headerRequestId = res.headers?.get?.('x-request-id') || null
  const contentType = res.headers?.get?.('content-type') || ''
  let payload = null
  if (contentType.includes('application/json') || res.status !== 204) {
    payload = await res.json().catch(() => null)
  }
  const requestId = payload?.requestId || headerRequestId || null

  if (!res.ok) {
    if (res.status >= 500) {
      const refSuffix = requestId ? ` (ref: ${requestId})` : ''
      throw new ApiError({
        status: res.status,
        requestId,
        kind: 'http',
        message: `The server had a problem${refSuffix}. Please try again.`,
      })
    }

    const cleanMessage = sanitizeServerMessage(payload?.error, res.status)
    const fallbackByStatus =
      res.status === 401
        ? 'Your session has expired. Please sign in again.'
        : res.status === 403
          ? 'You do not have permission to perform this action.'
          : res.status === 404
            ? 'The requested item was not found.'
            : `Request could not be completed (${res.status}).`

    throw new ApiError({
      status: res.status,
      requestId,
      kind: 'http',
      message: cleanMessage || fallbackByStatus,
      payload,
    })
  }

  return payload
}

export async function requestJson(url, options = {}) {
  const {
    timeoutMs = JSON_TIMEOUT_MS,
    signal,
    suppressUnauthorizedEvent = false,
    retryable = false,
    headers: customHeaders,
    ...rest
  } = options

  const method = (rest.method || 'GET').toUpperCase()
  const isMutating = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'
  const headers = {
    ...(rest.body && !(rest.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    ...(isMutating ? { 'X-CSRF-Protect': '1' } : {}),
    ...customHeaders,
  }

  const fetchOptions = {
    ...rest,
    method,
    headers,
  }

  const canRetryOnce = method === 'GET' || Boolean(retryable)

  for (let attempt = 0; attempt < (canRetryOnce ? 2 : 1); attempt += 1) {
    try {
      return await executeAttempt(url, fetchOptions, timeoutMs, signal)
    } catch (err) {
      if (isAbortError(err)) {
        throw err
      }

      if (err instanceof ApiError && err.status === 401 && !suppressUnauthorizedEvent && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'))
      }

      const retryableErr =
        attempt === 0 &&
        canRetryOnce &&
        err instanceof ApiError &&
        (err.kind === 'network' ||
          err.kind === 'timeout' ||
          (err.kind === 'http' && err.status === 503))

      if (retryableErr) {
        await waitWithSignal(350, signal)
        continue
      }

      throw err
    }
  }
}

export function requestUpload(
  url,
  formData,
  { signal, timeoutMs = UPLOAD_TIMEOUT_MS, onProgress } = {}
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }

    if (isOfflineNow()) {
      reject(
        new ApiError({
          status: 0,
          requestId: null,
          kind: 'offline',
          message: 'You appear to be offline. Please check your connection and try again.',
        })
      )
      return
    }

    const xhr = new XMLHttpRequest()
    xhr.open('POST', url, true)
    xhr.timeout = timeoutMs
    xhr.responseType = 'text'

    let settled = false
    const cleanup = () => {
      signal?.removeEventListener('abort', onExternalAbort)
    }

    const fail = (err) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }

    const succeed = (payload) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(payload)
    }

    const onExternalAbort = () => {
      try {
        xhr.abort()
      } catch {
        // Ignore abort cleanup errors
      }
      fail(createAbortError())
    }

    signal?.addEventListener('abort', onExternalAbort, { once: true })

    xhr.upload.onprogress = (event) => {
      if (settled) return
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.max(0, Math.round((event.loaded / event.total) * 100)))
        onProgress?.(pct)
      } else {
        onProgress?.(null)
      }
    }

    xhr.upload.onload = () => {
      if (!settled) {
        onProgress?.(100)
      }
    }

    xhr.ontimeout = () => {
      fail(
        new ApiError({
          status: 0,
          requestId: null,
          kind: 'timeout',
          message: 'Image upload failed. Please try again.',
        })
      )
    }

    xhr.onerror = () => {
      if (signal?.aborted) {
        fail(createAbortError())
        return
      }
      if (isOfflineNow()) {
        fail(
          new ApiError({
            status: 0,
            requestId: null,
            kind: 'offline',
            message: 'You appear to be offline. Please check your connection and try again.',
          })
        )
        return
      }
      fail(
        new ApiError({
          status: 0,
          requestId: null,
          kind: 'network',
          message: 'Image upload failed. Please try again.',
        })
      )
    }

    xhr.onabort = () => {
      fail(createAbortError())
    }

    xhr.onload = () => {
      let payload = null
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : null
      } catch {
        payload = null
      }

      if (xhr.status >= 200 && xhr.status < 300 && payload?.url) {
        onProgress?.(100)
        succeed(payload)
        return
      }

      const rawMsg = payload?.message || payload?.error?.message || payload?.error
      const safeMsg = sanitizeServerMessage(rawMsg, xhr.status)
      const sanitizedWithoutProvider =
        safeMsg && !/imagekit/i.test(safeMsg) ? safeMsg : ''
      fail(
        new ApiError({
          status: xhr.status || 0,
          requestId: null,
          kind: 'http',
          message: sanitizedWithoutProvider || 'Image upload failed. Please try again.',
        })
      )
    }

    try {
      xhr.send(formData)
    } catch {
      fail(
        new ApiError({
          status: 0,
          requestId: null,
          kind: 'network',
          message: 'Image upload failed. Please try again.',
        })
      )
    }
  })
}
