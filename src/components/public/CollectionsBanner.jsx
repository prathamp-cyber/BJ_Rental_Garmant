import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { buildSrcSet, imageUrl } from '../../lib/imageUrl'
import { usePublicSite } from './PublicLayout'

function resolveDestination(banner) {
  if (!banner) return '#collections-catalogue'
  const type = banner.link_type
  const value = String(banner.link_value || '').trim()
  if (type === 'category' && value) {
    return `/collections/${encodeURIComponent(value)}`
  }
  if (type === 'piece' && value) {
    return `/product/${encodeURIComponent(value)}`
  }
  if (type === 'new_arrivals') {
    return '/new-arrivals'
  }
  if (type === 'url' && value) {
    return value
  }
  return '#collections-catalogue'
}

export default function CollectionsBanner({ banners: bannersProp = null, placement = 'collections' }) {
  const { pageBanners = [] } = usePublicSite() || {}
  const activeBanners = Array.isArray(bannersProp)
    ? bannersProp
    : pageBanners.filter((b) => b.placement === placement)

  const [activeIdx, setActiveIdx] = useState(0)

  useEffect(() => {
    setActiveIdx(0)
  }, [placement, activeBanners.length])

  useEffect(() => {
    if (activeBanners.length <= 1) return undefined
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % activeBanners.length)
    }, 5500)
    return () => clearInterval(timer)
  }, [activeBanners.length])

  if (!Array.isArray(activeBanners) || activeBanners.length === 0) {
    return null
  }

  const banner = activeBanners[activeIdx] || activeBanners[0]
  const desktopUrl = banner.image_url || ''
  const mobileUrl = banner.mobile_image_url || ''
  if (!desktopUrl) return null

  const destination = resolveDestination(banner)
  const ariaLabel = banner.headline
    ? `${banner.headline} — Explore`
    : 'Storefront Campaign Banner'

  const desktopSrc = imageUrl(desktopUrl)
  const desktopSrcSet = buildSrcSet(desktopUrl, [768, 1280, 1600, 1920])
  const mobileSrcSet = mobileUrl ? buildSrcSet(mobileUrl, [480, 768, 1080]) : ''

  const imageElement = (
    <picture className="block w-full">
      {mobileUrl && mobileSrcSet && (
        <source media="(max-width: 767px)" srcSet={mobileSrcSet} sizes="100vw" />
      )}
      <img
        key={banner.id}
        src={desktopSrc}
        srcSet={desktopSrcSet || undefined}
        sizes="100vw"
        alt={ariaLabel}
        loading="eager"
        decoding="async"
        fetchPriority="high"
        className="w-full h-auto block object-contain bg-maroon-deep transition-transform duration-500 ease-out group-hover:scale-[1.008]"
      />
    </picture>
  )

  const handleHashClick = (e, targetHash) => {
    if (!targetHash.startsWith('#')) return
    e.preventDefault()
    const target = document.getElementById(targetHash.slice(1))
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const isExternal = /^https?:\/\//i.test(destination)
  const isHash = destination.startsWith('#')

  return (
    <section
      aria-label="Featured Collection Campaign"
      data-placement={placement}
      className="relative w-full bg-maroon-deep border-b border-gold/30 overflow-hidden pt-[calc(var(--header-h)+env(safe-area-inset-top))] md:pt-0"
    >
      {isHash ? (
        <a
          href={destination}
          onClick={(e) => handleHashClick(e, destination)}
          aria-label={ariaLabel}
          className="group block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-inset"
        >
          {imageElement}
        </a>
      ) : isExternal ? (
        <a
          href={destination}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={ariaLabel}
          className="group block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-inset"
        >
          {imageElement}
        </a>
      ) : (
        <Link
          to={destination}
          aria-label={ariaLabel}
          className="group block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-inset"
        >
          {imageElement}
        </Link>
      )}

      {activeBanners.length > 1 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-xs">
          {activeBanners.map((b, idx) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              aria-label={`Show banner ${idx + 1}`}
              className={`h-2 rounded-full transition-all cursor-pointer ${
                idx === activeIdx ? 'w-5 bg-gold-light' : 'w-2 bg-white/60 hover:bg-white'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  )
}
