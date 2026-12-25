import React, { Suspense, lazy } from 'react'
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import PublicLayout from './components/public/PublicLayout'
import ChunkAwareErrorBoundary from './components/ui/ChunkAwareErrorBoundary'
import RouteErrorBoundary from './components/ui/RouteErrorBoundary'
import { FirstRouteReadySignal, SplashHost } from './components/ui/BrandedSplash'
import { lazyWithRetry } from './lib/chunkRecovery'
import { ToastProvider } from './lib/ToastContext'

const HomePage = lazy(lazyWithRetry(() => import('./pages/public/HomePage')))
const CollectionsPage = lazy(lazyWithRetry(() => import('./pages/public/CollectionsPage')))
const NewArrivalsPage = lazy(lazyWithRetry(() => import('./pages/public/NewArrivalsPage')))
const ProductPage = lazy(lazyWithRetry(() => import('./pages/public/ProductPage')))
const AboutPage = lazy(lazyWithRetry(() => import('./pages/public/AboutPage')))
const ReviewsPage = lazy(lazyWithRetry(() => import('./pages/public/ReviewsPage')))
const ContactPage = lazy(lazyWithRetry(() => import('./pages/public/ContactPage')))
const LocalLandingPage = lazy(lazyWithRetry(() => import('./pages/public/LocalLandingPage')))
const NotFoundPage = lazy(lazyWithRetry(() => import('./pages/public/NotFoundPage')))

const AdminRoutes = lazy(lazyWithRetry(() => import('./components/admin/AdminRoutes')))

function PageFallback() {
  return <div className="min-h-[70vh] bg-cream" aria-hidden="true" />
}

export default function App() {
  return (
    <ChunkAwareErrorBoundary>
      <HelmetProvider>
        <ToastProvider>
          <SplashHost />
          <Router>
          <RouteErrorBoundary fullScreen>
            <Suspense fallback={<PageFallback />}>
              <FirstRouteReadySignal />
              <Routes>
              {/* Public Storefront Routes */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/collections" element={<CollectionsPage />} />
                <Route path="/collections/:categorySlug" element={<CollectionsPage />} />
                <Route path="/new-arrivals" element={<NewArrivalsPage />} />
                <Route path="/product/:slug" element={<ProductPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/reviews" element={<ReviewsPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/bridal-outfits" element={<LocalLandingPage />} />
                <Route path="/engagement-outfits" element={<LocalLandingPage />} />
                <Route path="/reception-outfits" element={<LocalLandingPage />} />
                <Route path="/cholis" element={<LocalLandingPage />} />
                <Route path="/designer-gowns" element={<LocalLandingPage />} />
                <Route path="/indo-western-sarees" element={<LocalLandingPage />} />
                <Route path="/wedding-wear-boutique" element={<LocalLandingPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              {/* Lazy-loaded Owner Portal */}
              <Route path="/admin/*" element={<AdminRoutes />} />
            </Routes>
            </Suspense>
          </RouteErrorBoundary>
          </Router>
        </ToastProvider>
      </HelmetProvider>
    </ChunkAwareErrorBoundary>
  )
}
