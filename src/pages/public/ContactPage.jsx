import React from 'react'
import { MapPin, Clock, Phone, MessageCircle, Instagram, Mail } from 'lucide-react'
import { usePublicSite } from '../../components/public/PublicLayout'
import { buildWhatsAppHref, buildCallHref } from '../../lib/publicApi'
import { SHOP_CONFIG, buildAddressMapsUrl, formatPhoneDisplay } from '../../config/shop'
import { buildBreadcrumbSchema, buildBusinessSchema } from '../../lib/schema'
import { trackDirectionsClick, trackPhoneClick, trackWhatsAppClick } from '../../lib/analytics'
import CallbackForm from '../../components/public/CallbackForm'
import OrnamentalDivider from '../../components/public/OrnamentalDivider'
import PublicSeo from '../../components/public/PublicSeo'
import CollectionsBanner from '../../components/public/CollectionsBanner'
import Reveal from '../../components/public/Reveal'

export default function ContactPage() {
  const { settings } = usePublicSite()
  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const city = settings?.city || SHOP_CONFIG.city
  const phone = settings?.phone || SHOP_CONFIG.phone
  const phoneDisplay = formatPhoneDisplay(phone) || SHOP_CONFIG.phoneDisplay
  const address = settings?.address || SHOP_CONFIG.address
  const email = settings?.email || SHOP_CONFIG.email
  const openingHours = settings?.opening_hours || SHOP_CONFIG.openingHours
  const instagramUrl = settings?.instagram_url || SHOP_CONFIG.instagramUrl
  const mapsUrl = settings?.maps_url || SHOP_CONFIG.mapsUrl || buildAddressMapsUrl(address)
  const waHref = buildWhatsAppHref(
    settings?.whatsapp_number || SHOP_CONFIG.whatsapp || phone,
    `Hello ${shopName}, I would like to book an appointment.`
  )
  const callHref = buildCallHref(phone)

  const hasContactDetails = Boolean(
    address ||
      openingHours ||
      mapsUrl ||
      callHref ||
      waHref ||
      email ||
      instagramUrl
  )

  return (
    <>
      <PublicSeo
        title={`Contact & Showroom Visit | ${shopName}`}
        description={`Visit ${shopName} in ${city || SHOP_CONFIG.city} for Bridal, Engagement, and Reception outfits, Cholis, Gowns, and Indo-Western Sarees to buy or rent.`}
        canonicalPath="/contact"
        image="/og-share-image.png"
        jsonLd={[
          buildBusinessSchema(settings),
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Contact', path: '/contact' },
          ]),
        ]}
      />

      <CollectionsBanner placement="contact" />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-16 space-y-8 sm:space-y-10">

      <Reveal immediate className="text-center space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-dark">
          Showroom &amp; Appointments
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-bold text-ink">
          Contact {shopName}
        </h1>
        <OrnamentalDivider />
      </Reveal>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <Reveal immediate className={hasContactDetails ? 'lg:col-span-6' : 'lg:col-span-8 lg:col-start-3'}>
          <div className="bg-surface rounded-2xl border border-sand p-6 sm:p-8 shadow-sm space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">Request a Callback</h2>
              <p className="text-sm text-ink-muted mt-1">
                Leave your number and wedding date or styling requirement—our showroom team will call you back.
              </p>
            </div>
            <CallbackForm source="website" />
          </div>
        </Reveal>

        {hasContactDetails && (
          <Reveal index={1} stepMs={60} className="lg:col-span-6 space-y-4">
            <div className="bg-surface rounded-2xl border border-sand p-6 sm:p-8 shadow-sm space-y-5">
              <h2 className="font-display text-2xl font-bold text-ink">Showroom Details</h2>

              <div className="space-y-4 text-sm text-ink">
                {address && (
                  <div className="flex items-start gap-3">
                    <MapPin className="w-5 h-5 text-maroon flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-ink">Address</p>
                      <p className="text-ink-muted mt-0.5">{address}</p>
                    </div>
                  </div>
                )}

                {settings?.opening_hours && (
                  <div className="flex items-start gap-3">
                    <Clock className="w-5 h-5 text-maroon flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-ink">Opening Hours</p>
                      <p className="text-ink-muted mt-0.5">{settings.opening_hours}</p>
                    </div>
                  </div>
                )}

                {callHref && phoneDisplay && (
                  <div className="flex items-start gap-3">
                    <Phone className="w-5 h-5 text-maroon flex-shrink-0 mt-2.5" />
                    <div>
                      <p className="font-semibold text-ink">Phone</p>
                      <a
                        href={callHref}
                        onClick={() => trackPhoneClick('contact')}
                        className="text-maroon font-semibold hover:underline min-h-[44px] inline-flex items-center"
                      >
                        {phoneDisplay}
                      </a>
                    </div>
                  </div>
                )}

                {settings?.email && (
                  <div className="flex items-start gap-3">
                    <Mail className="w-5 h-5 text-maroon flex-shrink-0 mt-2.5" />
                    <div>
                      <p className="font-semibold text-ink">Email</p>
                      <a
                        href={`mailto:${settings.email}`}
                        className="text-maroon font-semibold hover:underline min-h-[44px] inline-flex items-center break-all"
                      >
                        {settings.email}
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackWhatsAppClick('contact', 'general')}
                    className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-maroon hover:bg-maroon-hover text-white text-sm font-semibold"
                  >
                    <MessageCircle className="w-4 h-4" />
                    WhatsApp
                  </a>
                )}
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackDirectionsClick('contact')}
                    className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl border border-sand bg-ivory hover:bg-ivory-soft text-ink text-sm font-semibold"
                  >
                    <MapPin className="w-4 h-4 text-maroon" />
                    Google Maps
                  </a>
                )}
                {instagramUrl && (
                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl border border-sand bg-ivory hover:bg-ivory-soft text-ink text-sm font-semibold"
                  >
                    <Instagram className="w-4 h-4 text-maroon" />
                    Instagram
                  </a>
                )}
              </div>
            </div>
          </Reveal>
        )}
      </div>
    </div>
    </>
  )
}
