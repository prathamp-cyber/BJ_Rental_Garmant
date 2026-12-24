import React from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth } from '../../lib/AuthContext'
import BrandLogo from './BrandLogo'

export default function ProtectedRoute() {
  const { user, loading, authError } = useAuth()

  if (loading) {
    return (
      <div
        className="min-h-[100dvh] bg-ivory flex items-center justify-center p-4"
        role="status"
        aria-live="polite"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandLogo size="circle" variant="circle" />
          <div className="inline-flex items-center gap-2 text-sm font-medium text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin text-maroon" />
            <span>Checking session...</span>
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/admin/login" state={authError ? { authError } : undefined} replace />
  }

  return <Outlet />
}
