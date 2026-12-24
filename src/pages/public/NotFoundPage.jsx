import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import OrnamentalDivider from '../../components/public/OrnamentalDivider'
import PublicSeo from '../../components/public/PublicSeo'
import BrandLogo from '../../components/ui/BrandLogo'
import { SHOP_CONFIG } from '../../config/shop'

export default function NotFoundPage() {
  return (
    <div className="max-w-xl mx-auto px-4 py-16 sm:py-20 text-center space-y-5">
      <PublicSeo title={`Page Not Found | ${SHOP_CONFIG.name}`} noindex />
      <div className="flex justify-center">
        <BrandLogo size="lg" variant="circle" />
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold-dark">404</p>
      <h1 className="font-display text-3xl sm:text-5xl font-bold text-ink">
        Page Not Found
      </h1>
      <OrnamentalDivider />
      <p className="text-sm sm:text-base text-ink-muted">
        We couldn&apos;t find the page you were looking for. Return to the showcase or browse our collections.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          to="/"
          className="btn-interactive cta-arrow-group inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-full bg-maroon hover:bg-maroon-hover text-white text-sm font-semibold"
        >
          <span>Back to Home</span>
          <ArrowRight className="w-4 h-4 cta-arrow" />
        </Link>
        <Link
          to="/collections"
          className="btn-interactive inline-flex items-center justify-center px-6 py-3 min-h-[44px] rounded-full border border-sand bg-surface hover:bg-ivory-soft text-ink text-sm font-semibold"
        >
          Browse Collections
        </Link>
      </div>
    </div>
  )
}
