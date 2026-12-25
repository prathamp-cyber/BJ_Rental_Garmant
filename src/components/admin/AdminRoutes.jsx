import React, { Suspense, lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { AuthProvider } from '../../lib/AuthContext'
import { lazyWithRetry } from '../../lib/chunkRecovery'
import Layout from '../ui/Layout'
import ProtectedRoute from '../ui/ProtectedRoute'
import ChunkAwareErrorBoundary from '../ui/ChunkAwareErrorBoundary'
import RouteErrorBoundary from '../ui/RouteErrorBoundary'

const LoginPage = lazy(lazyWithRetry(() => import('../../pages/LoginPage')))
const DashboardPage = lazy(lazyWithRetry(() => import('../../pages/DashboardPage')))
const InventoryListPage = lazy(lazyWithRetry(() => import('../../pages/InventoryListPage')))
const InventoryNewPage = lazy(lazyWithRetry(() => import('../../pages/InventoryNewPage')))
const InventoryDetailPage = lazy(lazyWithRetry(() => import('../../pages/InventoryDetailPage')))
const BookingsListPage = lazy(lazyWithRetry(() => import('../../pages/BookingsListPage')))
const BookingsNewPage = lazy(lazyWithRetry(() => import('../../pages/BookingsNewPage')))
const NewEntryPage = lazy(lazyWithRetry(() => import('../../pages/NewEntryPage')))
const FindEntryPage = lazy(lazyWithRetry(() => import('../../pages/FindEntryPage')))
const BookingsDetailPage = lazy(lazyWithRetry(() => import('../../pages/BookingsDetailPage')))
const WebsiteHeroPage = lazy(lazyWithRetry(() => import('../../pages/WebsiteHeroPage')))
const WebsiteCategoriesPage = lazy(lazyWithRetry(() => import('../../pages/WebsiteCategoriesPage')))
const WebsiteSettingsPage = lazy(lazyWithRetry(() => import('../../pages/WebsiteSettingsPage')))
const WebsiteEnquiriesPage = lazy(lazyWithRetry(() => import('../../pages/WebsiteEnquiriesPage')))
const WebsiteReviewsPage = lazy(lazyWithRetry(() => import('../../pages/WebsiteReviewsPage')))

function AdminPageFallback() {
  return (
    <div className="space-y-4 py-2" aria-busy="true" aria-label="Loading page">
      <div className="admin-skeleton h-7 w-48 rounded-lg" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="admin-skeleton h-24 rounded-xl" />
        <div className="admin-skeleton h-24 rounded-xl" />
        <div className="admin-skeleton h-24 rounded-xl" />
        <div className="admin-skeleton h-24 rounded-xl" />
      </div>
      <div className="admin-skeleton h-48 rounded-xl" />
    </div>
  )
}

export default function AdminRoutes() {
  return (
    <ChunkAwareErrorBoundary>
      <AuthProvider>
        <Helmet>
          <meta name="robots" content="noindex,nofollow" />
        </Helmet>
        <Suspense fallback={<AdminPageFallback />}>
          <Routes>
            <Route
              path="login"
              element={
                <RouteErrorBoundary fullScreen>
                  <LoginPage />
                </RouteErrorBoundary>
              }
            />

            <Route element={<ProtectedRoute />}>
              <Route element={<Layout />}>
                <Route index element={<Navigate to="/admin/dashboard" replace />} />
                <Route path="dashboard" element={<RouteErrorBoundary><DashboardPage /></RouteErrorBoundary>} />

                <Route path="inventory" element={<RouteErrorBoundary><InventoryListPage /></RouteErrorBoundary>} />
                <Route path="inventory/new" element={<RouteErrorBoundary><InventoryNewPage /></RouteErrorBoundary>} />
                <Route path="inventory/:id" element={<RouteErrorBoundary><InventoryDetailPage /></RouteErrorBoundary>} />

                <Route path="new-entry" element={<RouteErrorBoundary><NewEntryPage /></RouteErrorBoundary>} />
                <Route path="find-entry" element={<RouteErrorBoundary><FindEntryPage /></RouteErrorBoundary>} />

                <Route path="bookings" element={<RouteErrorBoundary><BookingsListPage /></RouteErrorBoundary>} />
                <Route path="bookings/new" element={<RouteErrorBoundary><BookingsNewPage /></RouteErrorBoundary>} />
                <Route path="bookings/:id" element={<RouteErrorBoundary><BookingsDetailPage /></RouteErrorBoundary>} />

                <Route path="website" element={<Navigate to="/admin/website/enquiries" replace />} />
                <Route path="website/hero" element={<RouteErrorBoundary><WebsiteHeroPage /></RouteErrorBoundary>} />
                <Route path="website/categories" element={<RouteErrorBoundary><WebsiteCategoriesPage /></RouteErrorBoundary>} />
                <Route path="website/settings" element={<RouteErrorBoundary><WebsiteSettingsPage /></RouteErrorBoundary>} />
                <Route path="website/enquiries" element={<RouteErrorBoundary><WebsiteEnquiriesPage /></RouteErrorBoundary>} />
                <Route path="website/reviews" element={<RouteErrorBoundary><WebsiteReviewsPage /></RouteErrorBoundary>} />
                <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </AuthProvider>
    </ChunkAwareErrorBoundary>
  )
}
