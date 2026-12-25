import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SHOP_CONFIG } from '../../config/shop'
import { usePrefersReducedMotion } from '../../lib/motion'
import {
  getInitialSplashDecision,
  isAdminRoutePath,
  markIntroDone,
  markIntroSeen,
  removeStaticSplash,
  signalFirstRouteRendered,
} from '../../lib/splashController'

/**
 * Single shared branded overlay used for both the first-visit Intro screen
 * ("intro") and the every-load Loader screen ("loader"). Styling lives
 * critically in index.html so handoff from #bj-static-splash is seamless.
 */
export function BrandedSplash({
  variant = 'loader',
  exiting = false,
  exitDurationMs = 500,
  reducedMotion = false,
  elapsedMs = 0,
  onSkip,
  shopName = SHOP_CONFIG.name,
}) {
  const isIntro = variant === 'intro'
  const logoSrc = SHOP_CONFIG.logos?.circle || '/brand/logo-circle.svg'

  const timingVars = useMemo(() => {
    const offset = Math.max(0, Math.round(elapsedMs))
    return {
      '--bj-logo-delay': `${150 - offset}ms`,
      '--bj-line-delay': `${850 - offset}ms`,
    }
  }, [elapsedMs])

  const exitClass = exiting
    ? exitDurationMs <= 250
      ? 'is-exiting-fast'
      : exitDurationMs <= 500
        ? 'is-exiting-loader'
        : 'is-exiting'
    : ''

  const rootClasses = [
    'bj-splash-overlay',
    isIntro ? 'is-intro' : 'is-loader',
    reducedMotion ? 'is-reduced' : '',
    exitClass,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={isIntro ? shopName : 'Loading'}
      data-testid="branded-splash"
      data-variant={variant}
      style={timingVars}
      onClick={isIntro && !exiting ? onSkip : undefined}
      className={rootClasses}
    >
      <div className="bj-splash-vignette" aria-hidden="true" />
      <div className="bj-splash-center">
        <div className="bj-splash-logo-wrap">
          <div className="bj-splash-ring" aria-hidden="true" />
          <img
            src={logoSrc}
            width={168}
            height={168}
            alt=""
            aria-hidden="true"
            decoding="sync"
            fetchpriority="high"
            className="bj-splash-logo"
          />
        </div>

        {isIntro && <span className="bj-splash-hairline" aria-hidden="true" />}
      </div>
    </div>
  )
}

/**
 * Coordinates the initial splash overlay across first visit (intro) vs
 * repeat in-session page load (loader), gated by first-route + page readiness.
 */
export function SplashHost() {
  const reducedMotion = usePrefersReducedMotion()
  const initialDecision = useMemo(() => getInitialSplashDecision(), [])

  const isInitialAdmin = isAdminRoutePath(initialDecision.pathname)
  const isInitialHome = initialDecision.pathname === '/'
  const wasIntro = initialDecision.mode === 'intro'

  const [phase, setPhase] = useState(() => initialDecision.mode) // 'intro' | 'loader' | 'exiting' | 'done'
  const [exitMs, setExitMs] = useState(500)

  const minReachedRef = useRef(false)
  const exitedRef = useRef(false)
  const timersRef = useRef([])
  const exitTimerRef = useRef(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      clearTimeout(id)
    }
    timersRef.current = []
  }, [])

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current)
        exitTimerRef.current = null
      }
    }
  }, [])

  const finishSplash = useCallback(() => {
    exitTimerRef.current = null
    markIntroDone()
    setPhase('done')
    if (typeof document !== 'undefined') {
      document.body.style.overflow = ''
    }
  }, [])

  const beginExit = useCallback(
    (durationMs) => {
      if (exitedRef.current) return
      exitedRef.current = true
      clearTimers()
      if (wasIntro) {
        markIntroSeen()
      }
      const d = reducedMotion ? 300 : durationMs
      setExitMs(d)
      setPhase('exiting')
      exitTimerRef.current = setTimeout(finishSplash, d)
    },
    [clearTimers, finishSplash, reducedMotion, wasIntro]
  )

  const isAppReady = useCallback(() => {
    if (typeof window === 'undefined') return true
    if (!window.__BJ_ROUTE_READY__) return false
    if (isInitialHome && !window.__BJ_HOME_READY__) return false
    if (isInitialAdmin && !window.__BJ_AUTH_READY__) return false
    return true
  }, [isInitialAdmin, isInitialHome])

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      removeStaticSplash()
    })
    return () => cancelAnimationFrame(rafId)
  }, [])

  useEffect(() => {
    const handlePageShow = (e) => {
      if (e.persisted) {
        exitedRef.current = true
        clearTimers()
        removeStaticSplash()
        markIntroDone()
        setPhase('done')
        document.body.style.overflow = ''
      }
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [clearTimers])

  useEffect(() => {
    if (phase === 'done' || phase === 'exiting') return undefined

    const now = performance.now()
    const elapsed = Math.max(0, now - (initialDecision.startTs || now))
    const minWaitMs = reducedMotion
      ? wasIntro
        ? 1000
        : isInitialAdmin
          ? 600
          : 800
      : wasIntro
        ? 2200
        : isInitialAdmin
          ? 600
          : 850

    const maybeExit = () => {
      if (!minReachedRef.current || exitedRef.current) return
      if (isAppReady()) {
        beginExit(reducedMotion ? 300 : wasIntro && phaseRef.current === 'intro' ? 600 : 500)
      }
    }

    const minDelay = Math.max(0, minWaitMs - elapsed)
    const tMin = setTimeout(() => {
      minReachedRef.current = true
      if (isAppReady()) {
        beginExit(reducedMotion ? 300 : wasIntro ? 600 : 500)
      } else if (wasIntro) {
        setPhase((cur) => (cur === 'intro' ? 'loader' : cur))
      }
    }, minDelay)
    timersRef.current.push(tMin)

    const maxWaitRemaining = Math.max(200, 5000 - elapsed)
    const tMax = setTimeout(() => {
      if (!exitedRef.current) {
        beginExit(reducedMotion ? 300 : 500)
      }
    }, maxWaitRemaining)
    timersRef.current.push(tMax)

    window.addEventListener('bj-splash:route-ready', maybeExit)
    window.addEventListener('bj-splash:home-ready', maybeExit)
    window.addEventListener('bj-splash:auth-ready', maybeExit)

    return () => {
      window.removeEventListener('bj-splash:route-ready', maybeExit)
      window.removeEventListener('bj-splash:home-ready', maybeExit)
      window.removeEventListener('bj-splash:auth-ready', maybeExit)
      clearTimers()
    }
  }, [
    beginExit,
    clearTimers,
    initialDecision.startTs,
    isAppReady,
    isInitialAdmin,
    phase,
    reducedMotion,
    wasIntro,
  ])

  useEffect(() => {
    if (phase === 'intro' || phase === 'loader') {
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = ''
      }
    }
    document.body.style.overflow = ''
    return undefined
  }, [phase])

  const handleSkip = useCallback(() => {
    if (phaseRef.current === 'intro') {
      beginExit(250)
    }
  }, [beginExit])

  if (phase === 'done') return null

  const displayVariant =
    phase === 'exiting' ? (wasIntro ? 'intro' : 'loader') : phase

  return (
    <BrandedSplash
      variant={displayVariant}
      exiting={phase === 'exiting'}
      exitDurationMs={exitMs}
      reducedMotion={reducedMotion}
      elapsedMs={Math.max(0, performance.now() - (initialDecision.startTs || performance.now()))}
      onSkip={phase === 'intro' ? handleSkip : undefined}
    />
  )
}

export function FirstRouteReadySignal() {
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      signalFirstRouteRendered()
    })
    return () => cancelAnimationFrame(raf)
  }, [])
  return null
}
