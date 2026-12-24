import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { setupVitePreloadRecovery } from './lib/chunkRecovery'

setupVitePreloadRecovery()

// Load Google Analytics 4 only when a valid Measurement ID is configured at build time
const gaMeasurementId = String(import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim()
if (/^G-[A-Z0-9]+$/i.test(gaMeasurementId) && typeof document !== 'undefined') {
  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() {
    window.dataLayer.push(arguments)
  }
  window.gtag('js', new Date())
  window.gtag('config', gaMeasurementId, { anonymize_ip: true })

  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`
  document.head.appendChild(script)
}

// Inject Google Search Console verification meta tag only when configured
const gscToken = String(import.meta.env.VITE_GSC_VERIFICATION || '').trim()
if (gscToken && typeof document !== 'undefined') {
  const meta = document.createElement('meta')
  meta.name = 'google-site-verification'
  meta.content = gscToken
  document.head.appendChild(meta)
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
