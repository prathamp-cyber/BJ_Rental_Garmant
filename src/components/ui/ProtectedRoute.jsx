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
        className="min-h-[100dvh] bg-cream flex items-center justify-center p-4"
        role="status"
        aria-live="polite"
      >
        <div className="w-full max-w-md flex flex-col items-center gap-4 text-center admin-page-enter">
          <BrandLogo size="circle" variant="circle" />
          <div className="inline-flex items-center gap-2 text-sm font-medium text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin text-brown" />
            <span>Checking session...</span>
          </div>
          <div className="w-full space-y-2.5 pt-2" aria-hidden="true">
            <div className="admin-skeleton h-10 w-3/4 mx-auto rounded-xl" />
            <div className="admin-skeleton h-20 w-full rounded-xl" />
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
