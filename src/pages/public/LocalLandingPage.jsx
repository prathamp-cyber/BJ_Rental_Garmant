import React, { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowRight,
  MapPin,
  Phone,
  MessageCircle,
  Instagram,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react'
import { LOCAL_LANDING_MAP } from '../../config/localLandingPages'
import {
  SHOP_CONFIG,
  buildAddressMapsUrl,
  extractInstagramHandle,
  formatPhoneDisplay,
} from '../../config/shop'
import { publicApi, buildWhatsAppHref, buildCallHref } from '../../lib/publicApi'
import { buildBusinessSchema, buildBreadcrumbSchema } from '../../lib/schema'
import { trackPhoneClick, trackWhatsAppClick, trackDirectionsClick } from '../../lib/analytics'
import { usePublicSite } from '../../components/public/PublicLayout'
import PublicSeo from '../../components/public/PublicSeo'
import PublicProductCard from '../../components/public/PublicProductCard'
import OrnamentalDivider from '../../components/public/OrnamentalDivider'
import Reveal from '../../components/public/Reveal'
import NotFoundPage from './NotFoundPage'

export default function LocalLandingPage() {
  const { pathname } = useLocation()
  const page = LOCAL_LANDING_MAP[pathname]
  const { settings } = usePublicSite()
  const [products, setProducts] = useState([])
  const [loadingProducts, setLoadingProducts] = useState(true)

  useEffect(() => {
    if (!page) return undefined
    let active = true
    setLoadingProducts(true)
    publicApi
      .getProducts({
        page: 1,
        pageSize: 8,
        category: page.queryParams?.category || 'ALL',
        mode: page.queryParams?.mode || 'ALL',
        sort: 'featured',
      })
      .then((res) => {
        if (!active) return
        setProducts(res.products || [])
        setLoadingProducts(false)
      })
      .catch(() => {
        if (!active) return
        setProducts([])
        setLoadingProducts(false)
      })
    return () => {
      active = false
    }
  }, [page])

  if (!page) {
    return <NotFoundPage />
  }

  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const city = settings?.city || SHOP_CONFIG.city
  const phoneRaw = settings?.phone || SHOP_CONFIG.phone
  const phoneDisplay = formatPhoneDisplay(phoneRaw) || SHOP_CONFIG.phoneDisplay
  const address = settings?.address || SHOP_CONFIG.address
  const mapsUrl = settings?.maps_url || SHOP_CONFIG.mapsUrl || buildAddressMapsUrl(address)
  const instagramUrl = settings?.instagram_url || SHOP_CONFIG.instagramUrl
  const instagramHandle = extractInstagramHandle(instagramUrl, SHOP_CONFIG.instagram)
  const showPrices = Boolean(settings?.show_prices_publicly)
  const callHref = buildCallHref(phoneRaw)
  const waHref = buildWhatsAppHref(
    settings?.whatsapp_number || SHOP_CONFIG.whatsapp || phoneRaw,
    `Hello ${shopName}, I am enquiring about ${page.shortLabel}.`
  )

  const jsonLd = [
    buildBusinessSchema(settings),
    buildBreadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: page.shortLabel, path: page.path },
    ]),
  ]

  return (
    <div className="pb-12 space-y-12 sm:space-y-16">
      <PublicSeo
        title={page.title}
        description={page.metaDescription}
        canonicalPath={page.path}
        image={page.heroImage}
        jsonLd={jsonLd}
      />

      {/* Hero Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-12">
        <nav
          aria-label="Breadcrumb"
          className="text-xs sm:text-sm text-ink-muted flex items-center gap-1.5 mb-5"
        >
          <Link to="/" className="hover:text-maroon min-h-[44px] inline-flex items-center px-1 rounded">
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink font-medium truncate">{page.shortLabel}</span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-dark">
              {page.eyebrow}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-bold text-ink leading-[1.08]">
              {page.h1}
            </h1>
            <p className="text-base sm:text-lg text-ink-muted leading-relaxed">
              {page.intro}
            </p>
            <p className="text-sm text-ink-muted leading-relaxed">{page.editorialNote}</p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={page.collectionHref}
                className="btn-interactive cta-arrow-group inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-maroon hover:bg-maroon-hover text-white text-sm font-semibold shadow-xs"
              >
                <span>{page.collectionLabel}</span>
                <ArrowRight className="w-4 h-4 cta-arrow" />
              </Link>
              <Link
                to="/contact"
                className="btn-interactive inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-xl border border-sand bg-surface hover:border-maroon text-ink text-sm font-semibold"
              >
                <span>Book Showroom Visit</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative aspect-[4/5] max-w-md mx-auto rounded-2xl overflow-hidden border border-sand bg-ivory-soft shadow-sm">
              <img
                src={page.heroImage}
                alt={page.heroAlt}
                width={1600}
                height={2112}
                loading="eager"
                decoding="sync"
                style={{ objectPosition: page.heroPos || '50% 20%' }}
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#2A1C14]/75 via-transparent to-transparent pointer-events-none"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                <p className="text-[11px] uppercase tracking-[0.2em] text-gold-light font-semibold">
                  {city && city !== 'Your City' ? `${shopName} · ${city}` : shopName}
                </p>
                <p className="font-display text-xl font-bold mt-0.5">Buy or Rent · Showroom Trials</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-gold-dark">
            Showroom Highlights
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">
            {page.highlightsTitle}
          </h2>
          <OrnamentalDivider />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {page.highlights.map((item, idx) => (
            <Reveal
              key={item.title}
              index={idx}
              stepMs={55}
              className="bg-surface border border-sand rounded-2xl p-6 space-y-2.5 shadow-xs"
            >
              <div className="w-9 h-9 rounded-xl bg-maroon-light text-maroon border border-maroon-border flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <h3 className="font-display text-xl font-bold text-ink">{item.title}</h3>
              <p className="text-sm text-ink-muted leading-relaxed">{item.body}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Live Catalogue Selection */}
      {(loadingProducts || products.length > 0) && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-sand pb-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold-dark">
                Live Showroom Selection
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                Available Styles at {shopName}
              </h2>
            </div>
            <Link
              to={page.collectionHref}
              className="cta-arrow-group btn-interactive inline-flex items-center gap-1.5 text-sm font-semibold text-maroon hover:text-maroon-hover min-h-[44px]"
            >
              <span>{page.collectionLabel}</span>
              <ArrowRight className="w-4 h-4 cta-arrow" />
            </Link>
          </div>

          {loadingProducts ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[4/5] rounded-2xl bg-ivory-soft border border-sand animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
              {products.slice(0, 8).map((product, idx) => (
                <Reveal key={product.id} index={idx} stepMs={45} maxDelayMs={320}>
                  <PublicProductCard product={product} showPrices={showPrices} />
                </Reveal>
              ))}
            </div>
          )}
        </section>
      )}

      {/* FAQs */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="text-center space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-gold-dark">
            Common Questions
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">
            Frequently Asked Questions
          </h2>
          <OrnamentalDivider />
        </div>

        <dl className="space-y-4">
          {page.faqs.map((faq) => (
            <div
              key={faq.q}
              className="bg-surface border border-sand rounded-2xl p-5 sm:p-6 shadow-xs space-y-2"
            >
              <dt className="font-display text-lg sm:text-xl font-bold text-ink flex items-start gap-2.5">
                <HelpCircle className="w-5 h-5 text-maroon flex-shrink-0 mt-0.5" />
                <span>{faq.q}</span>
              </dt>
              <dd className="text-sm sm:text-base text-ink-muted leading-relaxed pl-7">{faq.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Related Guides */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-surface border border-sand rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold-dark">
            Explore More at {shopName}
          </p>
          <div className="flex flex-wrap gap-2.5">
            {page.relatedLinks.map((lnk) => (
              <Link
                key={lnk.to}
                to={lnk.to}
                className="btn-interactive inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl border border-sand bg-ivory/60 hover:border-maroon hover:text-maroon text-sm font-semibold text-ink"
              >
                <span>{lnk.label}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Verified NAP Showroom CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-maroon-deep text-ivory rounded-2xl p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-6 items-center heritage-pattern">
          <div className="md:col-span-7 space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-light">
              Showroom &amp; Appointments
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Visit {shopName}
            </h2>
            {address && (
              <p className="text-sm sm:text-base text-ivory/90 flex items-start gap-2.5">
                <MapPin className="w-5 h-5 text-gold-light flex-shrink-0 mt-0.5" />
                <span>{address}</span>
              </p>
            )}
            {callHref && (
              <p className="text-sm text-ivory/90 flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-gold-light flex-shrink-0" />
                <a
                  href={callHref}
                  onClick={() => trackPhoneClick(page.path)}
                  className="hover:text-gold-light font-semibold underline-offset-4 hover:underline"
                >
                  {phoneDisplay}
                </a>
              </p>
            )}
          </div>
          <div className="md:col-span-5 flex flex-col gap-3">
            <Link
              to="/contact"
              className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl bg-gold-light hover:bg-ivory text-ink font-bold text-sm shadow"
            >
              <span>Request Callback / Visit</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackWhatsAppClick(page.path, page.shortLabel)}
                className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl border border-gold-light/50 bg-maroon/60 hover:bg-maroon text-white font-semibold text-sm"
              >
                <MessageCircle className="w-4 h-4 text-gold-light" />
                <span>Enquire on WhatsApp</span>
              </a>
            )}
            <div className="flex flex-wrap gap-2">
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackDirectionsClick(page.path)}
                  className="btn-interactive flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-white/25 hover:bg-white/10 text-ivory font-semibold text-sm"
                >
                  <MapPin className="w-4 h-4 text-gold-light" />
                  <span>Directions</span>
                </a>
              )}
              {instagramUrl && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-interactive flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-white/25 hover:bg-white/10 text-ivory font-semibold text-sm"
                >
                  <Instagram className="w-4 h-4 text-gold-light" />
                  <span>{instagramHandle || 'Instagram'}</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
