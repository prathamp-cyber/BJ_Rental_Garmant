import React, { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle } from 'lucide-react'
import PieceForm from '../components/inventory/PieceForm'
import { api } from '../lib/api'
import { formatErrorMessage } from '../lib/httpClient'
import { useToast } from '../lib/ToastContext'

export default function InventoryNewPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const isSubmittingRef = useRef(false)

  const handleSubmit = async (formData) => {
    if (isSubmittingRef.current) return
    isSubmittingRef.current = true
    setIsSubmitting(true)
    setSubmitError(null)

    try {
      const photos = Array.isArray(formData.photos) ? formData.photos : []

      const created = await api.createPiece({
        sku: formData.sku || undefined,
        name: formData.name,
        category: formData.category,
        size: formData.size,
        available_sizes: Array.isArray(formData.available_sizes) ? formData.available_sizes : undefined,
        size_availability: formData.size_availability,
        color: formData.color || null,
        available_for_rent: Boolean(formData.available_for_rent),
        available_for_sale: Boolean(formData.available_for_sale),
        sale_price: formData.sale_price,
        sale_discount: formData.sale_discount,
        rent_price: formData.rent_price,
        default_deposit: formData.default_deposit,
        stock_quantity: formData.stock_quantity,
        status: formData.status || 'available',
        photos,
        listing_type: formData.listing_type,
        is_published: Boolean(formData.is_published),
        is_featured: Boolean(formData.is_featured),
        is_sold_out: Boolean(formData.is_sold_out),
        public_description: formData.public_description || null,
      })

      if (created?._warnings?.includes('no_photo')) {
        toast.warning(
          'Garment piece added and published without a photo — a placeholder is shown on the website.'
        )
      } else {
        toast.success('Garment piece added to inventory.')
      }
      navigate('/admin/inventory')
    } catch (err) {
      console.error('Failed to create piece:', err)
      const msg = formatErrorMessage(err, 'Failed to create inventory piece.')
      setSubmitError(msg)
      toast.error(msg)
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-sans text-2xl font-semibold text-ink tracking-tight">Add New Garment Piece</h1>
        <p className="text-sm text-ink-muted">
          Enter garment details and photos to add to your boutique catalogue.
        </p>
      </div>

      {submitError && (
        <div role="alert" className="bg-beige/40 border border-brown/40 text-ink p-4 rounded-xl flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-brown flex-shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      <PieceForm onSubmit={handleSubmit} isSubmitting={isSubmitting} />
    </div>
  )
}
