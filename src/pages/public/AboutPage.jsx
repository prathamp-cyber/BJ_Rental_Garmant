import React from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Phone,
  Instagram,
  MapPin,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  UserCheck,
  Repeat,
} from 'lucide-react'
import { usePublicSite } from '../../components/public/PublicLayout'
import { buildCallHref } from '../../lib/publicApi'
import {
  SHOP_CONFIG,
  buildAddressMapsUrl,
  extractInstagramHandle,
  formatPhoneDisplay,
} from '../../config/shop'
import { resolveCategoryCoverUrl, resolveCategoryObjectPosition } from '../../lib/categoryImages'
import { buildBreadcrumbSchema, buildBusinessSchema } from '../../lib/schema'
import { trackDirectionsClick, trackPhoneClick } from '../../lib/analytics'
import OptimizedImage from '../../components/public/OptimizedImage'
import OrnamentalDivider from '../../components/public/OrnamentalDivider'
import ProductPlaceholder from '../../components/public/ProductPlaceholder'
import PublicSeo from '../../components/public/PublicSeo'
import CollectionsBanner from '../../components/public/CollectionsBanner'
import Reveal from '../../components/public/Reveal'

const OFFERINGS = [
  {
    key: 'bridal-couture',
    title: 'Bridal Couture',
    description:
      'Richly embroidered bridal outfits crafted for wedding rituals, pheras, and timeless portraits.',
    to: '/bridal-outfits',
    matchSlugs: ['bridal-lehengas', 'bridal', 'cholis', 'designer-cholis'],
  },
  {
    key: 'engagement-reception',
    title: 'Engagement & Reception Wear',
    description:
      'Champagne, pastel, and metallic silhouettes tailored for engagements, sangeet nights, and receptions.',
    to: '/engagement-outfits',
    matchSlugs: ['engagement-outfits', 'engagement', 'reception-gowns', 'reception'],
  },
  {
    key: 'cholis-gowns',
    title: 'Designer Cholis & Gowns',
    description:
      'Hand-embellished bridal cholis and flowing couture gowns curated for effortless movement and fit.',
    to: '/designer-gowns',
    matchSlugs: ['designer-cholis', 'cholis', 'reception-gowns', 'gowns'],
  },
  {
    key: 'indo-western-sarees',
    title: 'Indo-Western Sarees',
    description:
      'Contemporary pre-draped sarees, belted silhouettes, and fusion drapes for effortless celebration wear.',
    to: '/indo-western-sarees',
    matchSlugs: ['indo-western-sarees', 'indo-western'],
  },
  {
    key: 'buy-rent',
    title: 'Rent & Buy Services',
    description:
      'Flexible boutique options—rent couture cleanly for your celebration dates or purchase a cherished heirloom outfit.',
    to: '/collections?mode=rent',
    matchSlugs: ['bridal-lehengas', 'reception-gowns', 'designer-cholis'],
  },
  {
    key: 'showroom-trials',
    title: 'Showroom Trials',
    description:
      'Dedicated in-person showroom trials to explore fabrics, shimmer tones, and fit.',
    to: '/contact',
    matchSlugs: ['bridal-lehengas', 'engagement-outfits', 'festive-ensembles'],
  },
]

const REASONS_TO_VISIT = [
  {
    icon: UserCheck,
    title: 'Personal Showroom Experience',
    description:
      'One-on-one styling assistance in our showroom so you can explore silhouettes and fabrics without rush.',
  },
  {
    icon: Repeat,
    title: 'Options to Buy or Rent',
    description:
      'Choose whether to make an outfit yours permanently or rent a curated piece for your celebration.',
  },
  {
    icon: Sparkles,
    title: 'Occasion-Focused Styling',
    description:
      'Cohesive silhouettes tailored separately for bridal ceremonies, engagements, sangeet nights, and receptions.',
  },
  {
    icon: CheckCircle2,
    title: 'In-Person Product Selection',
    description:
      'See fabric texture, embroidery work, and colour tones firsthand and try pieces before deciding.',
  },
]

export default function AboutPage() {
  const { settings, categories } = usePublicSite()
  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const city = settings?.city || SHOP_CONFIG.city
  const hasRealCity = Boolean(city && city !== 'Your City')
  const phone = settings?.phone || SHOP_CONFIG.phone
  const phoneDisplay = formatPhoneDisplay(phone) || SHOP_CONFIG.phoneDisplay
  const address = settings?.address || SHOP_CONFIG.address
  const instagramUrl = settings?.instagram_url || SHOP_CONFIG.instagramUrl
  const instagramHandle = extractInstagramHandle(instagramUrl, SHOP_CONFIG.instagram)
  const mapsUrl = settings?.maps_url || SHOP_CONFIG.mapsUrl || buildAddressMapsUrl(address)
  const callHref = buildCallHref(phone)

  const findCategoryCover = (slugs = []) => {
    for (const slug of slugs) {
      const cat = categories.find((c) => c.slug === slug)
      const url = cat ? resolveCategoryCoverUrl(cat) : null
      if (url) {
        return { url, objPos: resolveCategoryObjectPosition(cat), alt: cat.name }
      }
    }
    return null
  }

  const heroCategory =
    categories.find((c) => c.slug === 'bridal-lehengas') ||
    categories.find((c) => c.slug === 'indo-western-sarees') ||
    categories.find((c) => resolveCategoryCoverUrl(c))
  const heroVisualUrl = heroCategory ? resolveCategoryCoverUrl(heroCategory) : null

  return (
    <>
      <PublicSeo
        title={`About ${shopName} | Bridal & Occasion Couture Boutique`}
        description={`Learn about ${shopName} in ${city || SHOP_CONFIG.city} — Bridal, Engagement, and Reception outfits including Cholis, Gowns, and Indo-Western Sarees available to buy or rent.`}
        canonicalPath="/about"
        image="/og-share-image.png"
        jsonLd={[
          buildBusinessSchema(settings),
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'About Us', path: '/about' },
          ]),
        ]}
      />

      <CollectionsBanner placement="about" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14 space-y-14 sm:space-y-20">

      {/* 1. Hero Section */}
      <Reveal
        as="section"
        immediate
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
      >
        <div className="lg:col-span-7 space-y-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-dark">
            {shopName} · {city}
          </p>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold text-ink leading-[1.08]">
            Elegance for Every Occasion
          </h1>
          <p className="text-base sm:text-lg text-ink-muted leading-relaxed max-w-2xl">
            At {shopName}, we bring together curated Bridal, Engagement, and Reception outfits—including
            designer Cholis, flowing Gowns, and contemporary Indo-Western Sarees—thoughtfully
            styled so you can buy a cherished piece or rent it effortlessly for your celebration.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/collections"
              className="btn-interactive cta-arrow-group inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-maroon hover:bg-maroon-hover text-white text-sm font-semibold shadow-xs"
            >
              <span>Explore Collections</span>
              <ArrowRight className="w-4 h-4 cta-arrow" />
            </Link>
            <Link
              to="/contact"
              className="btn-interactive inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-xl border border-sand bg-surface hover:border-maroon text-ink text-sm font-semibold"
            >
              <span>Contact Showroom</span>
            </Link>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="relative aspect-[4/5] max-w-md mx-auto rounded-2xl overflow-hidden border border-sand bg-ivory-soft shadow-sm">
            <OptimizedImage
              src={heroVisualUrl}
              alt={`${shopName} bridal and occasion couture showcase`}
              width={640}
              widths={[400, 640]}
              sizes="(max-width: 1024px) 90vw, 40vw"
              priority
              className={`w-full h-full object-cover ${
                heroCategory ? resolveCategoryObjectPosition(heroCategory) : 'object-[50%_15%]'
              }`}
              fallback={
                <ProductPlaceholder
                  name={shopName}
                  category="Bridal & Occasion Couture"
                  variant="detail"
                />
              }
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#2A1C14]/75 via-transparent to-transparent pointer-events-none"
            />
            <div className="absolute inset-x-0 bottom-0 p-5 text-white">
              <p className="text-[11px] uppercase tracking-[0.2em] text-gold-light font-semibold">
                {hasRealCity ? city : shopName}
              </p>
              <p className="font-display text-xl font-bold mt-0.5">
                Showroom Trials &amp; Styling
              </p>
            </div>
          </div>
        </div>
      </Reveal>

      {/* 2. Our Story */}
      <Reveal
        as="section"
        className="bg-surface border border-sand rounded-2xl p-6 sm:p-10 lg:p-12 shadow-xs"
      >
        <div className="max-w-3xl mx-auto text-center space-y-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-dark">
            Our Story
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">
            A Refined Bridal &amp; Couture Rental Boutique
          </h2>
          <OrnamentalDivider />
          <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
            {shopName} serves brides, families, and wedding guests seeking timeless craftsmanship
            and contemporary silhouettes. From bridal and engagement couture to reception gowns,
            designer cholis, and Indo-Western sarees, every garment is curated for elegance,
            comfort, and poise.
          </p>
          {settings?.about_text && (
            <p className="text-sm sm:text-base text-ink leading-relaxed pt-1">
              {settings.about_text}
            </p>
          )}
        </div>
      </Reveal>

      {/* 3. What We Offer */}
      <section className="space-y-6 sm:space-y-8">
        <Reveal className="text-center space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-dark">
            Curated Wardrobe
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">What We Offer</h2>
          <OrnamentalDivider />
        </Reveal>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {OFFERINGS.map((item, idx) => {
            const visual = findCategoryCover(item.matchSlugs)
            return (
              <Reveal key={item.key} index={idx} stepMs={45} maxDelayMs={240}>
                <Link
                  to={item.to}
                  className="group product-card-interactive cta-arrow-group flex flex-col h-full bg-surface border border-sand hover:border-maroon/50 rounded-2xl overflow-hidden shadow-xs"
                >
                  {visual && (
                    <div className="aspect-[16/10] w-full overflow-hidden bg-maroon-deep">
                      <OptimizedImage
                        src={visual.url}
                        alt={item.title}
                        width={540}
                        widths={[360, 540]}
                        sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 30vw"
                        className={`w-full h-full object-cover ${visual.objPos} boutique-zoom-img`}
                      />
                    </div>
                  )}
                  <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <h3 className="font-display text-xl font-bold text-ink group-hover:text-maroon transition-colors">
                        {item.title}
                      </h3>
                      <p className="text-sm text-ink-muted leading-relaxed">{item.description}</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-maroon">
                      <span>Browse</span>
                      <ArrowRight className="w-3.5 h-3.5 cta-arrow" />
                    </span>
                  </div>
                </Link>
              </Reveal>
            )
          })}
        </div>
      </section>

      {/* 4. Why Visit Us */}
      <section className="space-y-6 sm:space-y-8">
        <Reveal className="text-center space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-dark">
            The Showroom Experience
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">Why Visit Us</h2>
          <OrnamentalDivider />
        </Reveal>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {REASONS_TO_VISIT.map((reason, idx) => {
            const Icon = reason.icon
            return (
              <Reveal key={reason.title} index={idx} stepMs={45} maxDelayMs={200}>
                <div className="h-full bg-surface border border-sand rounded-2xl p-5 sm:p-6 space-y-3 shadow-xs">
                  <div className="w-10 h-10 rounded-xl bg-maroon-light text-maroon border border-maroon-border flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-ink">{reason.title}</h3>
                  <p className="text-sm text-ink-muted leading-relaxed">{reason.description}</p>
                </div>
              </Reveal>
            )
          })}
        </div>
      </section>

      {/* 5. Visit Our Showroom */}
      <Reveal
        as="section"
        className="bg-maroon-deep text-ivory rounded-2xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center heritage-pattern"
      >
        <div className="lg:col-span-7 space-y-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-light">
            Visit Our Showroom
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Experience {shopName} in Person
          </h2>
          {address && (
            <div className="flex items-start gap-2.5 text-sm sm:text-base text-ivory/90">
              <MapPin className="w-5 h-5 text-gold-light flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>{address}</p>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackDirectionsClick('about')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-gold-light hover:text-white transition-colors"
                  >
                    <span>Open in Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-5 pt-1 text-sm">
            {callHref && phoneDisplay && (
              <a
                href={callHref}
                onClick={() => trackPhoneClick('about')}
                className="inline-flex items-center gap-2 text-ivory hover:text-gold-light font-semibold transition-colors min-h-[44px]"
              >
                <Phone className="w-4 h-4 text-gold-light" />
                <span>{phoneDisplay}</span>
              </a>
            )}
            {instagramUrl && (
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-gold-light hover:text-white font-semibold transition-colors min-h-[44px]"
              >
                <Instagram className="w-4 h-4" />
                <span>{instagramHandle || 'Instagram'}</span>
              </a>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-3">
          <Link
            to="/contact"
            className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl bg-gold-light hover:bg-ivory text-ink font-bold text-sm shadow"
          >
            <span>Enquire / Book Visit</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/reviews"
            className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl border border-gold-light/50 bg-maroon/60 hover:bg-maroon text-white font-semibold text-sm"
          >
            <span>Read Customer Reviews</span>
          </Link>
        </div>
      </Reveal>
    </div>
    </>
  )
}
