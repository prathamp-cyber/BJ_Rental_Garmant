import crypto from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { getConfig } from '../config.js'
import { query } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { createSharedRateLimiter, extractClientIp, userRateLimitKey } from '../utils/rateLimit.js'

const router = Router()

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024
const UPLOAD_EXPIRY_SECONDS = 300
const UPLOAD_FOLDER = '/garment-photos'
const IMAGEKIT_UPLOAD_URL = 'https://upload.imagekit.io/api/v1/files/upload'
const IMAGEKIT_FILES_API_BASE = 'https://api.imagekit.io/v1/files'

export async function deleteUnreferencedImageKitKeys(photoKeys = []) {
  const uniqueKeys = Array.from(
    new Set(
      (Array.isArray(photoKeys) ? photoKeys : [])
        .map((k) => String(k || '').trim())
        .filter((k) => k.startsWith(`${UPLOAD_FOLDER}/`))
    )
  )
  if (uniqueKeys.length === 0) return

  const { imagekitConfigured, imagekitPrivateKey: privateKey } = getConfig()
  if (!imagekitConfigured || !privateKey) return

  const authHeader = `Basic ${Buffer.from(`${privateKey}:`).toString('base64')}`

  for (const filePath of uniqueKeys) {
    try {
      const refRes = await query(
        `SELECT 1 FROM piece_photos WHERE photo_key = $1
         UNION ALL
         SELECT 1 FROM pieces WHERE photo_key = $1
         UNION ALL
         SELECT 1 FROM categories WHERE image_key = $1
         UNION ALL
         SELECT 1 FROM hero_slides WHERE image_key = $1 OR mobile_image_key = $1
         LIMIT 1`,
        [filePath]
      )
      if (refRes.rows.length > 0) continue

      const fileName = filePath.split('/').pop()
      if (!fileName) continue
      const searchUrl = `${IMAGEKIT_FILES_API_BASE}?searchQuery=${encodeURIComponent(`name="${fileName}"`)}&limit=5`
      const searchRes = await fetch(searchUrl, {
        method: 'GET',
        headers: { Authorization: authHeader },
        signal: AbortSignal.timeout(8000),
      }).catch(() => null)
      if (!searchRes || !searchRes.ok) continue

      const items = await searchRes.json().catch(() => [])
      const match = Array.isArray(items)
        ? items.find((item) => item?.filePath === filePath && item?.fileId)
        : null
      if (!match) continue

      await fetch(`${IMAGEKIT_FILES_API_BASE}/${encodeURIComponent(match.fileId)}`, {
        method: 'DELETE',
        headers: { Authorization: authHeader },
        signal: AbortSignal.timeout(8000),
      }).catch(() => null)
    } catch {
      // Best-effort storage cleanup
    }
  }
}

function generateSignedUploadParams(privateKey) {
  const token = crypto.randomUUID()
  const expire = Math.floor(Date.now() / 1000) + UPLOAD_EXPIRY_SECONDS
  const signature = crypto
    .createHmac('sha1', privateKey)
    .update(`${token}${expire}`)
    .digest('hex')
  return { token, expire, signature }
}

const uploadSignLimiter = createSharedRateLimiter({
  scope: 'upload_sign',
  limit: 120,
  windowMs: 60 * 60 * 1000,
  message: 'Too many upload requests. Please wait a moment and try again.',
  getKey: (req) => userRateLimitKey('upload_sign', req.user?.email || extractClientIp(req)),
})

const signUploadSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp'], {
    errorMap: () => ({ message: 'Unsupported file format. Please upload a JPEG, PNG, or WebP image.' }),
  }),
  size: z
    .number()
    .finite()
    .int()
    .positive('Image file appears empty or unreadable.')
    .max(MAX_UPLOAD_BYTES, 'Image file size must be 25MB or less.'),
})

const cleanupUploadSchema = z.object({
  fileId: z.string().trim().min(4).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid file identifier'),
})

router.post(
  '/sign',
  uploadSignLimiter,
  asyncHandler(async (req, res) => {
    const parsed = signUploadSchema.parse(req.body)

    const {
      imagekitConfigured,
      imagekitPublicKey: publicKey,
      imagekitPrivateKey: privateKey,
      imagekitUrlEndpoint: urlEndpoint,
    } = getConfig()

    if (!imagekitConfigured) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'upload_sign_not_configured',
          requestId: req.requestId,
          hasPublicKey: Boolean(publicKey),
          hasPrivateKey: Boolean(privateKey),
          hasUrlEndpoint: Boolean(urlEndpoint),
        })
      )
      throw new AppError(503, 'Photo uploads are not configured on the server yet.')
    }

    const { token, expire, signature } = generateSignedUploadParams(privateKey)

    console.info(
      JSON.stringify({
        level: 'info',
        event: 'upload_sign_issued',
        requestId: req.requestId,
        contentType: parsed.contentType,
        size: parsed.size,
      })
    )

    return res.status(200).json({
      data: {
        token,
        expire,
        signature,
        publicKey,
        urlEndpoint,
        uploadUrl: IMAGEKIT_UPLOAD_URL,
        folder: UPLOAD_FOLDER,
      },
    })
  })
)

router.post(
  '/cleanup',
  asyncHandler(async (req, res) => {
    const { fileId } = cleanupUploadSchema.parse(req.body)
    const { imagekitConfigured, imagekitPrivateKey: privateKey } = getConfig()
    if (!imagekitConfigured) {
      return res.status(200).json({ deleted: false })
    }

    const authHeader = `Basic ${Buffer.from(`${privateKey}:`).toString('base64')}`

    // Verify file metadata so we only clean up unreferenced uploads inside UPLOAD_FOLDER
    const detailsRes = await fetch(`${IMAGEKIT_FILES_API_BASE}/${encodeURIComponent(fileId)}/details`, {
      method: 'GET',
      headers: { Authorization: authHeader },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)

    if (!detailsRes || !detailsRes.ok) {
      return res.status(200).json({ deleted: false })
    }

    const details = await detailsRes.json().catch(() => null)
    const filePath = String(details?.filePath || '')
    if (!filePath.startsWith(`${UPLOAD_FOLDER}/`)) {
      return res.status(200).json({ deleted: false })
    }

    // Never delete if still referenced by any piece, photo gallery, category, or hero slide
    const refRes = await query(
      `SELECT 1 FROM piece_photos WHERE photo_key = $1
       UNION ALL
       SELECT 1 FROM pieces WHERE photo_key = $1
       UNION ALL
       SELECT 1 FROM categories WHERE image_key = $1
       UNION ALL
       SELECT 1 FROM hero_slides WHERE image_key = $1 OR mobile_image_key = $1
       LIMIT 1`,
      [filePath]
    )
    if (refRes.rows.length > 0) {
      return res.status(200).json({ deleted: false })
    }

    const delRes = await fetch(`${IMAGEKIT_FILES_API_BASE}/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: authHeader },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)

    const deleted = Boolean(delRes && (delRes.ok || delRes.status === 204))
    console.info(
      JSON.stringify({
        level: 'info',
        event: 'upload_orphan_cleanup',
        requestId: req.requestId,
        fileId,
        deleted,
      })
    )

    return res.status(200).json({ deleted })
  })
)

export default router
