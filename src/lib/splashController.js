const INTRO_SEEN_KEY = 'bj_intro_seen'

const ADMIN_PATH_PREFIXES = ['/admin']

export function isAdminRoutePath(pathname = '') {
  const clean = String(pathname || '/').toLowerCase()
  return ADMIN_PATH_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`)
  )
}

export function getIntroQueryOverride(search = '') {
  try {
    const params = new URLSearchParams(search)
    const val = params.get('intro')
    if (val === '1') return 'force'
    if (val === '0') return 'disable'
  } catch {
    // Ignore malformed query string
  }
  return null
}

export function hasSeenIntroInSession() {
  try {
    return window.sessionStorage?.getItem(INTRO_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

export function markIntroSeen() {
  try {
    window.sessionStorage?.setItem(INTRO_SEEN_KEY, '1')
  } catch {
    // Ignore storage restriction
  }
}

export function getInitialSplashDecision() {
  if (typeof window === 'undefined') {
    return { mode: 'loader', isAdmin: false, pathname: '/', startTs: 0 }
  }
  if (window.__BJ_SPLASH_INIT__?.mode) {
    return window.__BJ_SPLASH_INIT__
  }

  const pathname = window.location.pathname || '/'
  const admin = isAdminRoutePath(pathname)
  const override = getIntroQueryOverride(window.location.search)
  const mode = !admin && override !== 'disable' && (override === 'force' || !hasSeenIntroInSession())
    ? 'intro'
    : 'loader'

  return {
    mode,
    isAdmin: admin,
    pathname,
    startTs: performance.now(),
  }
}

export function removeStaticSplash() {
  if (typeof document === 'undefined') return
  const splash = document.getElementById('bj-static-splash')
  if (splash && splash.parentNode) {
    splash.parentNode.removeChild(splash)
  }
  const reload = document.getElementById('bj-static-reload')
  if (reload && reload.parentNode) {
    reload.parentNode.removeChild(reload)
  }
  document.documentElement.classList.remove('bj-splash-intro', 'bj-splash-loader')
}

export function markIntroDone() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.remove('bj-splash-intro', 'bj-splash-loader')
  if (!root.classList.contains('intro-done')) {
    root.classList.add('intro-done')
  }
  try {
    window.dispatchEvent(new CustomEvent('bj-splash:intro-done'))
  } catch {
    // Fallback for restricted environments
  }
}

export function signalFirstRouteRendered() {
  if (typeof window === 'undefined') return
  if (window.__BJ_ROUTE_READY__) return
  window.__BJ_ROUTE_READY__ = true
  try {
    window.dispatchEvent(new CustomEvent('bj-splash:route-ready'))
  } catch {
    // Ignore dispatch error
  }
}

export function signalHomeDataReady() {
  if (typeof window === 'undefined') return
  window.__BJ_HOME_READY__ = true
  try {
    window.dispatchEvent(new CustomEvent('bj-splash:home-ready'))
  } catch {
    // Ignore dispatch error
  }
}

export function signalAuthSessionReady() {
  if (typeof window === 'undefined') return
  window.__BJ_AUTH_READY__ = true
  try {
    window.dispatchEvent(new CustomEvent('bj-splash:auth-ready'))
  } catch {
    // Ignore dispatch error
  }
}
