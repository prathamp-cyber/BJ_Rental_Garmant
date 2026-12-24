import crypto from 'node:crypto'
import app from '../server/app.js'

if (!globalThis.__pdUnhandledRejectionGuardAttached) {
  globalThis.__pdUnhandledRejectionGuardAttached = true
  process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason))
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'serverless_unhandled_rejection',
        message: err.message,
        stack: err.stack || null,
      })
    )
  })
}

export default async function handler(req, res) {
  try {
    return await app(req, res)
  } catch (err) {
    const requestId = req?.requestId || crypto.randomUUID()
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'serverless_handler_crash',
        requestId,
        method: req?.method,
        path: req?.url,
        message: err?.message || String(err),
        stack: err?.stack || null,
      })
    )
    if (!res.headersSent) {
      res.setHeader('X-Request-Id', requestId)
      res.setHeader('Cache-Control', 'no-store')
      res.statusCode = 500
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(
        JSON.stringify({
          error: `Something went wrong on our side (ref: ${requestId})`,
          requestId,
        })
      )
    }
  }
}
