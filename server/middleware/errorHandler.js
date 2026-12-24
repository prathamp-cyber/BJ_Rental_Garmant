import crypto from 'node:crypto'
import { extractErrorCode, isTransientConnectionError } from '../db.js'
import { getConfig, logIncompleteConfigOnce } from '../config.js'

export class AppError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
    this.isOperational = true
  }
}

export function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}

export function requestContextMiddleware(req, res, next) {
  const requestId = crypto.randomUUID()
  req.requestId = requestId
  res.setHeader('X-Request-Id', requestId)

  const startNs = process.hrtime.bigint()

  res.on('finish', () => {
    const durationMs = Number((process.hrtime.bigint() - startNs) / 1000000n)
    const status = res.statusCode
    const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
    const cleanPath = (req.originalUrl || req.url || '/').split('?')[0]
    const errMeta = res.locals?.errorMeta || null

    const entry = {
      level,
      requestId,
      method: req.method,
      path: cleanPath,
      status,
      durationMs,
      ...(req.user?.email ? { user: req.user.email } : {}),
      ...(errMeta?.pgCode ? { pgCode: errMeta.pgCode } : {}),
      ...(errMeta?.constraint ? { constraint: errMeta.constraint } : {}),
      ...(errMeta?.detail ? { detail: errMeta.detail } : {}),
      ...(errMeta?.stack ? { stack: errMeta.stack } : {}),
    }

    const line = JSON.stringify(entry)
    if (level === 'error') {
      console.error(line)
    } else {
      console.log(line)
    }
  })

  next()
}

export function requireConfiguredServer(req, res, next) {
  const cfg = getConfig()
  if (cfg.ok) {
    return next()
  }

  logIncompleteConfigOnce(cfg)
  const requestId = req.requestId || crypto.randomUUID()
  res.setHeader('X-Request-Id', requestId)
  res.setHeader('Cache-Control', 'no-store')
  return res.status(503).json({
    error: 'Server is not configured',
    requestId,
  })
}

export function notFoundHandler(req, res) {
  const requestId = req.requestId || crypto.randomUUID()
  res.setHeader('X-Request-Id', requestId)
  res.setHeader('Cache-Control', 'no-store')
  return res.status(404).json({ error: 'Route not found', requestId })
}

function sendErrorResponse(res, requestId, statusCode, message) {
  res.setHeader('X-Request-Id', requestId)
  res.setHeader('Cache-Control', 'no-store')
  return res.status(statusCode).json({ error: message, requestId })
}

export function errorHandler(err, req, res, _next) {
  const requestId = req?.requestId || crypto.randomUUID()
  const pgCode = extractErrorCode(err)
  const constraint = err?.constraint || err?.error?.constraint || null
  const detail = err?.detail || err?.error?.detail || null

  const saveMeta = (includeStack = false) => {
    res.locals.errorMeta = {
      ...(pgCode ? { pgCode: String(pgCode) } : {}),
      ...(constraint ? { constraint } : {}),
      ...(detail ? { detail } : {}),
      ...(includeStack && err?.stack ? { stack: err.stack } : {}),
    }
  }

  if (err instanceof AppError) {
    saveMeta(err.statusCode >= 500)
    return sendErrorResponse(res, requestId, err.statusCode, err.message)
  }

  if (err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413) {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 413, 'Request body is too large')
  }

  if (err instanceof URIError) {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 400, 'Invalid URL encoding')
  }

  if (err?.type === 'entity.parse.failed') {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 400, 'Invalid JSON request body')
  }

  if (err?.name === 'ZodError') {
    const firstIssue = err.issues?.[0]
    const message = firstIssue
      ? `${firstIssue.path.join('.') || 'input'}: ${firstIssue.message}`
      : 'Validation failed'
    saveMeta(false)
    return sendErrorResponse(res, requestId, 400, message)
  }

  if (pgCode === '22P02') {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 400, 'invalid id or value')
  }

  if (pgCode === '22001' || pgCode === '22003') {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 422, 'Input value exceeds allowed length or range')
  }

  if (pgCode === '23502') {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 400, 'Missing required field')
  }

  if (pgCode === '23503') {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 409, 'Operation blocked by related records.')
  }

  if (pgCode === '23505') {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 409, 'A record with this unique value already exists.')
  }

  if (pgCode === '23514') {
    saveMeta(false)
    return sendErrorResponse(res, requestId, 422, 'Input value violates data constraints')
  }

  if (pgCode === '23P01') {
    saveMeta(false)
    return sendErrorResponse(
      res,
      requestId,
      409,
      'Selected dates overlap an existing booking for this garment piece.'
    )
  }

  if (pgCode === '57014') {
    saveMeta(true)
    return sendErrorResponse(res, requestId, 504, 'Request timed out')
  }

  if (isTransientConnectionError(err)) {
    saveMeta(true)
    res.setHeader('Retry-After', '5')
    return sendErrorResponse(res, requestId, 503, 'Database is waking up, please retry')
  }

  saveMeta(true)
  return sendErrorResponse(
    res,
    requestId,
    500,
    `Something went wrong on our side (ref: ${requestId})`
  )
}
