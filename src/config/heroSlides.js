import { SHOP_CONFIG } from './shop.js'
import { MOCK_HERO } from './mockShowcase.js'

/**
 * Fallback showcase configuration for HeroCarousel when no uploaded hero banners
 * exist in the database. Real hero_slides uploaded via Admin -> Hero Banners take priority.
 */
export const DEFAULT_HERO_SLIDES = [
  {
    id: 'wear-your-dream',
    eyebrow: MOCK_HERO.eyebrow,
    headline: MOCK_HERO.headline,
    subheadline: MOCK_HERO.subline,
    cta_label: MOCK_HERO.primaryCtaLabel,
    link_type: 'url',
    link_value: MOCK_HERO.primaryCtaTo,
    secondary_cta_label: MOCK_HERO.secondaryCtaLabel,
    alt: `${SHOP_CONFIG.name} — ${SHOP_CONFIG.tagline}`,
  },
]
