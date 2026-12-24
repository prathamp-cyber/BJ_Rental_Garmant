/**
 * Lightweight GA4 event tracking helper.
 * Active only when VITE_GA_MEASUREMENT_ID is configured at build time.
 */
const GA_ID =
  typeof import.meta !== 'undefined' ? String(import.meta.env?.VITE_GA_MEASUREMENT_ID || '').trim() : ''

export function isAnalyticsEnabled() {
  return Boolean(GA_ID && typeof window !== 'undefined' && typeof window.gtag === 'function')
}

export function trackEvent(eventName, params = {}) {
  if (!isAnalyticsEnabled()) return
  try {
    window.gtag('event', eventName, params)
  } catch {
    // Ignore analytics transport errors
  }
}

export function trackPhoneClick(source = 'site') {
  trackEvent('phone_click', { event_category: 'engagement', source })
}

export function trackWhatsAppClick(source = 'site', context = '') {
  trackEvent('whatsapp_click', { event_category: 'engagement', source, context })
}

export function trackDirectionsClick(source = 'site') {
  trackEvent('directions_click', { event_category: 'engagement', source })
}

export function trackContactSubmit(source = 'callback_request', intent = '') {
  trackEvent('contact_submit', { event_category: 'conversion', source, intent })
}

export function trackProductEnquiry(productSlug, mode = 'buy', channel = 'callback') {
  trackEvent('product_enquiry', {
    event_category: 'conversion',
    product_slug: productSlug,
    mode,
    channel,
  })
}

export function trackCollectionVisit(category = 'ALL', mode = 'all') {
  trackEvent('collection_view', {
    event_category: 'navigation',
    category,
    mode,
  })
}

export function trackModeSelection(mode, context = 'collections') {
  trackEvent('mode_select', {
    event_category: 'engagement',
    mode,
    context,
  })
}
