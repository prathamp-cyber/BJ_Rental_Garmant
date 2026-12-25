import './env.js'
import { validateStartupEnv } from './env.js'
import app from './app.js'
import { closePool } from './db.js'

try {
  validateStartupEnv()
} catch (err) {
  console.error(
    JSON.stringify({
      level: 'error',
      event: 'startup_config_error',
      message: err.message,
      ...(Array.isArray(err.issues) ? { variables: err.issues } : {}),
    })
  )
  process.exit(1)
}

const PORT = Number(process.env.PORT) || 3001

const server = app.listen(PORT, () => {
  console.log(`Express API server listening on http://localhost:${PORT}`)
})

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `Error: Port ${PORT} is already in use. Stop the process using port ${PORT} before starting the Express API server.`
    )
    process.exit(1)
  }
  console.error(
    JSON.stringify({
      level: 'error',
      event: 'server_listen_error',
      code: err?.code || null,
      message: err?.message || String(err),
    })
  )
  process.exit(1)
})

let shuttingDown = false
async function gracefulShutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true

  console.log(JSON.stringify({ level: 'info', event: 'shutdown_start', signal }))
  const forceExitTimer = setTimeout(() => {
    process.exit(1)
  }, 5000)
  forceExitTimer.unref?.()

  try {
    await new Promise((resolve) => server.close(resolve))
    await closePool()
    clearTimeout(forceExitTimer)
    process.exit(0)
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'shutdown_error',
        message: err?.message || String(err),
      })
    )
    process.exit(1)
  }
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'))
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))

process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason))
  console.error(
    JSON.stringify({
      level: 'error',
      event: 'unhandled_rejection',
      message: err.message,
      stack: err.stack || null,
    })
  )
})

process.on('uncaughtException', (err) => {
  console.error(
    JSON.stringify({
      level: 'error',
      event: 'uncaught_exception',
      message: err?.message || String(err),
      stack: err?.stack || null,
    })
  )
  if (!server.listening) {
    process.exit(1)
  }
})
