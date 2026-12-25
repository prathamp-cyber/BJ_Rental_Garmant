import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Star, AlertCircle, RefreshCw, MessageSquareQuote, Send } from 'lucide-react'
import { publicApi, subscribeVisibilityRevalidate } from '../../lib/publicApi'
import { formatErrorMessage, isAbortError } from '../../lib/httpClient'
import { useToast } from '../../lib/ToastContext'
import { usePublicSite } from '../../components/public/PublicLayout'
import { SHOP_CONFIG } from '../../config/shop'
import { buildBreadcrumbSchema, buildBusinessSchema } from '../../lib/schema'
import OrnamentalDivider from '../../components/public/OrnamentalDivider'
import PublicSeo from '../../components/public/PublicSeo'
import CollectionsBanner from '../../components/public/CollectionsBanner'
import Reveal from '../../components/public/Reveal'

const PAGE_SIZE = 12

function formatReviewDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return ''
  }
}

function StarRow({ rating, sizeClass = 'w-4 h-4' }) {
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${sizeClass} ${
            star <= rating ? 'fill-tan text-tan' : 'text-beige'
          }`}
          aria-hidden="true"
        />
      ))}
    </div>
  )
}

export default function ReviewsPage() {
  const toast = useToast()
  const { settings } = usePublicSite()
  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const city = settings?.city || SHOP_CONFIG.city

  const [reviews, setReviews] = useState([])
  const [summary, setSummary] = useState({ total_approved: 0, average_rating: null })
  const [page, setPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)

  const [customerName, setCustomerName] = useState('')
  const [rating, setRating] = useState(5)
  const [hoverRating, setHoverRating] = useState(0)
  const [reviewText, setReviewText] = useState('')
  const [contactInfo, setContactInfo] = useState('')
  const [websiteHp, setWebsiteHp] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)

  const listCtrlRef = useRef(null)
  const submitCtrlRef = useRef(null)

  const loadReviews = useCallback(async (pageNum = 1, append = false) => {
    if (!append) {
      listCtrlRef.current?.abort()
    }
    const controller = new AbortController()
    if (!append) listCtrlRef.current = controller

    if (append) setLoadingMore(true)
    else {
      setLoading(true)
      setError(null)
    }

    try {
      const res = await publicApi.getReviews({
        page: pageNum,
        pageSize: PAGE_SIZE,
        signal: controller.signal,
      })
      if (!append && listCtrlRef.current !== controller) return
      setReviews((prev) => (append ? [...prev, ...(res.reviews || [])] : res.reviews || []))
      setTotalCount(res.totalCount || 0)
      setSummary(res.summary || { total_approved: 0, average_rating: null })
      setPage(pageNum)
    } catch (err) {
      if (isAbortError(err)) return
      if (!append) {
        setError(formatErrorMessage(err, 'Unable to load customer reviews right now.'))
      }
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    loadReviews(1, false)
    const unsubscribe = subscribeVisibilityRevalidate(() => {
      loadReviews(1, false)
    })
    return () => {
      unsubscribe()
      listCtrlRef.current?.abort()
      submitCtrlRef.current?.abort()
    }
  }, [loadReviews])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return
    setSubmitError(null)

    const cleanName = customerName.trim()
    const cleanText = reviewText.trim()
    const cleanContact = contactInfo.trim()

    if (cleanName.length < 2 || cleanName.length > 80) {
      setSubmitError('Please enter your name (2 to 80 characters).')
      return
    }
    if (rating < 1 || rating > 5) {
      setSubmitError('Please select a star rating from 1 to 5.')
      return
    }
    if (cleanText.length < 10 || cleanText.length > 1000) {
      setSubmitError('Please write a review between 10 and 1000 characters.')
      return
    }

    submitCtrlRef.current?.abort()
    const controller = new AbortController()
    submitCtrlRef.current = controller

    setSubmitting(true)
    try {
      const res = await publicApi.submitReview(
        {
          customer_name: cleanName,
          rating,
          review_text: cleanText,
          contact_info: cleanContact || null,
          website: websiteHp,
        },
        { signal: controller.signal }
      )
      toast.success(
        res?.message ||
          'Thank you for sharing your experience. Your review has been submitted and will appear once approved.'
      )
      setCustomerName('')
      setRating(5)
      setReviewText('')
      setContactInfo('')
      setWebsiteHp('')
    } catch (err) {
      if (isAbortError(err)) return
      toast.error(formatErrorMessage(err, 'Failed to submit review. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  const hasApprovedReviews = summary.total_approved > 0 && summary.average_rating !== null
  const hasMore = reviews.length < totalCount

  const baseBusinessSchema = buildBusinessSchema(settings)
  // Only include visible approved reviews in schema when present (never fabricate reviews or aggregate ratings)
  const reviewSchemas =
    hasApprovedReviews && reviews.length > 0
      ? {
          ...baseBusinessSchema,
          review: reviews.map((rev) => ({
            '@type': 'Review',
            author: { '@type': 'Person', name: rev.customer_name },
            datePublished: rev.created_at ? new Date(rev.created_at).toISOString().split('T')[0] : undefined,
            reviewBody: rev.review_text,
            reviewRating: {
              '@type': 'Rating',
              ratingValue: Number(rev.rating),
              bestRating: 5,
              worstRating: 1,
            },
          })),
        }
      : baseBusinessSchema

  return (
    <>
      <PublicSeo
        title={`Customer Reviews | ${shopName}`}
        description={`Read verified customer reviews and share your showroom experience with ${shopName}.`}
        canonicalPath="/reviews"
        jsonLd={[
          reviewSchemas,
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Customer Reviews', path: '/reviews' },
          ]),
        ]}
      />

      <CollectionsBanner placement="reviews" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14 space-y-12 sm:space-y-16">

      {/* Page Heading */}
      <Reveal as="section" immediate className="text-center max-w-3xl mx-auto space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-brown-mid">
          {shopName} · Testimonials
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-bold text-ink">
          Words from Our Customers
        </h1>
        <OrnamentalDivider />
        <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
          Honest reflections from brides, families, and guests who visited {shopName} in{' '}
          {city || SHOP_CONFIG.city} for wedding and celebration wear.
        </p>
      </Reveal>

      {/* Overall Rating Summary (only rendered when approved reviews exist) */}
      {hasApprovedReviews && (
        <Reveal
          as="section"
          className="max-w-xl mx-auto bg-surface border border-beige rounded-2xl px-6 py-5 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 shadow-xs text-center sm:text-left"
        >
          <div className="flex items-baseline gap-1.5">
            <span className="font-display text-4xl font-bold text-brown">
              {Number(summary.average_rating).toFixed(1)}
            </span>
            <span className="text-sm font-medium text-ink-muted">/ 5</span>
          </div>
          <div className="hidden sm:block h-10 w-px bg-beige" aria-hidden="true" />
          <div className="space-y-1">
            <StarRow rating={Math.round(Number(summary.average_rating))} sizeClass="w-5 h-5" />
            <p className="text-xs font-medium text-ink-muted">
              Based on {summary.total_approved} approved{' '}
              {summary.total_approved === 1 ? 'review' : 'reviews'}
            </p>
          </div>
        </Reveal>
      )}

      {/* Approved Reviews List */}
      <section aria-label="Approved customer reviews" className="space-y-6">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="bg-surface border border-beige rounded-2xl p-6 space-y-4 animate-pulse"
              >
                <div className="h-4 w-24 bg-beige/40 rounded" />
                <div className="space-y-2">
                  <div className="h-3.5 w-full bg-beige/40 rounded" />
                  <div className="h-3.5 w-5/6 bg-beige/40 rounded" />
                </div>
                <div className="h-4 w-1/3 bg-beige/40 rounded pt-2" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="max-w-lg mx-auto bg-beige/40 border border-brown/40 text-ink p-6 rounded-2xl text-center space-y-4">
            <AlertCircle className="w-7 h-7 mx-auto text-brown" />
            <p className="text-sm font-medium">{error}</p>
            <button
              type="button"
              onClick={() => loadReviews(1, false)}
              className="btn-interactive inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-surface border border-beige hover:bg-cream text-ink font-semibold text-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
          </div>
        ) : reviews.length === 0 ? (
          <div className="max-w-lg mx-auto bg-surface border border-beige rounded-2xl p-8 text-center space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-cream text-brown flex items-center justify-center mx-auto">
              <MessageSquareQuote className="w-6 h-6" />
            </div>
            <h2 className="font-display text-2xl font-bold text-ink">
              Be the first to share your experience
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Verified customer reviews will appear here after moderation. Visited {shopName}{' '}
              recently? Leave your feedback below.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {reviews.map((review) => (
                <article
                  key={review.id}
                  className="bg-surface border border-beige rounded-2xl p-6 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <StarRow rating={review.rating} />
                    <p className="text-sm sm:text-base text-ink leading-relaxed whitespace-pre-line">
                      &ldquo;{review.review_text}&rdquo;
                    </p>
                  </div>
                  <div className="pt-3 border-t border-beige/70 flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-ink truncate">
                      {review.customer_name}
                    </span>
                    <span className="text-xs text-ink-muted flex-shrink-0">
                      {formatReviewDate(review.created_at)}
                    </span>
                  </div>
                </article>
              ))}
            </div>

            {hasMore && (
              <div className="text-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => loadReviews(page + 1, true)}
                  className="btn-interactive inline-flex items-center justify-center px-6 py-2.5 min-h-[44px] rounded-xl border border-brown text-brown hover:bg-brown hover:text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore ? 'Loading...' : 'Load more reviews'}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Customer Review Submission Form */}
      <Reveal
        as="section"
        aria-label="Write a review"
        className="max-w-2xl mx-auto bg-surface border border-beige rounded-2xl p-6 sm:p-8 shadow-xs space-y-5"
      >
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-brown-mid">
            Share Your Feedback
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Write a Customer Review
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted">
            Submissions are reviewed by our team before publishing. Private contact details are never displayed.
          </p>
        </div>

        {submitError && (
          <div
            role="alert"
            className="bg-beige/40 border border-brown/40 text-ink p-3.5 rounded-xl flex items-center gap-2.5 text-sm font-medium"
          >
            <AlertCircle className="w-4 h-4 text-brown flex-shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Honeypot field */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="review-website-hp">Website</label>
            <input
              id="review-website-hp"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={websiteHp}
              onChange={(e) => setWebsiteHp(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="review-customer-name"
                className="block text-sm font-semibold text-ink mb-1"
              >
                Your Name <span className="text-brown">*</span>
              </label>
              <input
                id="review-customer-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Aarav Patel"
                className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-beige bg-cream/40 text-base sm:text-sm text-ink focus:ring-2 focus:ring-brown/15 focus:border-brown focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-sm font-semibold text-ink mb-1">
                Rating <span className="text-brown">*</span>
              </span>
              <div
                role="radiogroup"
                aria-label="Star rating"
                className="inline-flex items-center gap-1 min-h-[44px]"
              >
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = star <= (hoverRating || rating)
                  return (
                    <button
                      key={star}
                      type="button"
                      role="radio"
                      aria-checked={rating === star}
                      aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      className="p-1.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-beige/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tan"
                    >
                      <Star
                        className={`w-6 h-6 transition-colors ${
                          active ? 'fill-tan text-tan' : 'text-beige'
                        }`}
                      />
                    </button>
                  )
                })}
                <span className="ml-2 text-xs font-medium text-ink-muted">{rating} / 5</span>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="review-text" className="block text-sm font-semibold text-ink mb-1">
              Your Review <span className="text-brown">*</span>
            </label>
            <textarea
              id="review-text"
              required
              minLength={10}
              maxLength={1000}
              rows={4}
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              placeholder="Tell us about your outfit, fitting experience, or showroom visit..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-beige bg-cream/40 text-base sm:text-sm text-ink focus:ring-2 focus:ring-brown/15 focus:border-brown focus:outline-none"
            />
            <p className="text-[11px] text-ink-muted mt-1 text-right tabular-nums">
              {reviewText.trim().length} / 1000
            </p>
          </div>

          <div>
            <label htmlFor="review-contact" className="block text-sm font-semibold text-ink mb-1">
              Phone or Email <span className="text-xs font-normal text-ink-muted">(optional — kept private)</span>
            </label>
            <input
              id="review-contact"
              type="text"
              maxLength={120}
              value={contactInfo}
              onChange={(e) => setContactInfo(e.target.value)}
              placeholder="Optional for showroom verification only"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-beige bg-cream/40 text-base sm:text-sm text-ink focus:ring-2 focus:ring-brown/15 focus:border-brown focus:outline-none"
            />
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="btn-interactive w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-sm font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Submitting...' : 'Submit Review'}</span>
            </button>
          </div>
        </form>
      </Reveal>
    </div>
    </>
  )
}
