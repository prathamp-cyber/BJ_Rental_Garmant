import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { api } from './api'
import { isAbortError } from './httpClient'
import { signalAuthSessionReady } from './splashController'
import ReauthModal from '../components/ui/ReauthModal'

const AuthContext = createContext(null)

const AUTH_CHECK_TIMEOUT_MS = 8000
const SERVER_UNREACHABLE_MSG = 'Cannot reach the server. Check your connection and try again.'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState(null)
  const [reauthRequired, setReauthRequired] = useState(false)
  const activeControllerRef = useRef(null)
  const userRef = useRef(null)

  useEffect(() => {
    userRef.current = user
  }, [user])

  const checkAuth = useCallback(async ({ surfaceErrors = false } = {}) => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort()
    }

    const controller = new AbortController()
    activeControllerRef.current = controller
    let timedOut = false
    const timeoutId = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, AUTH_CHECK_TIMEOUT_MS)

    setLoading(true)
    setAuthError(null)

    try {
      const currentUser = await api.getMe({ signal: controller.signal })
      if (activeControllerRef.current === controller) {
        setUser(currentUser)
        setAuthError(null)
        setReauthRequired(false)
      }
    } catch (err) {
      if (activeControllerRef.current !== controller) {
        return
      }
      if (isAbortError(err) && !timedOut) {
        return
      }
      setUser(null)
      if (err?.status === 401 || (!surfaceErrors && !userRef.current)) {
        setAuthError(null)
      } else {
        setAuthError(
          timedOut
            ? 'Checking session took too long. Please try again.'
            : err?.message || SERVER_UNREACHABLE_MSG
        )
      }
    } finally {
      clearTimeout(timeoutId)
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null
        setLoading(false)
      }
      signalAuthSessionReady()
    }
  }, [])

  useEffect(() => {
    checkAuth()
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort()
      }
    }
  }, [checkAuth])

  useEffect(() => {
    const handleUnauthorized = () => {
      setAuthError(null)
      const pathname = typeof window !== 'undefined' ? window.location.pathname : ''
      const onProtectedAdminRoute =
        pathname.startsWith('/admin') && pathname !== '/admin/login'

      if (onProtectedAdminRoute && userRef.current) {
        // Keep current admin page mounted so unsaved form inputs are preserved
        setReauthRequired(true)
      } else {
        setReauthRequired(false)
        setUser((prev) => (prev ? null : prev))
      }
    }
    window.addEventListener('auth:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized)
  }, [])

  const login = useCallback(async (email, password, totpCode) => {
    const loggedInUser = await api.login(email, password, { totpCode })
    if (loggedInUser?.mfaRequired) {
      return { mfaRequired: true }
    }
    setAuthError(null)
    setReauthRequired(false)
    setUser(loggedInUser)
    return loggedInUser
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } finally {
      setAuthError(null)
      setReauthRequired(false)
      setUser(null)
    }
  }, [])

  const handleSignOutRedirect = useCallback(() => {
    setReauthRequired(false)
    setAuthError(null)
    setUser(null)
  }, [])

  const retryAuth = useCallback(() => checkAuth({ surfaceErrors: true }), [checkAuth])

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authError,
        reauthRequired,
        retryAuth,
        login,
        logout,
      }}
    >
      {children}
      <ReauthModal
        open={reauthRequired}
        defaultEmail={user?.email || ''}
        onSuccessLogin={login}
        onSignOutRedirect={handleSignOutRedirect}
      />
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
