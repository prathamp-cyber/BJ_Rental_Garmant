import assert from 'node:assert/strict'
import path from 'node:path'
import ImageKit from '@imagekit/nodejs'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

const ownerEmail = (process.env.OWNER_EMAIL || '').trim()
const ownerPassword = process.env.OWNER_PASSWORD_PLAIN
const publicKey = (process.env.IMAGEKIT_PUBLIC_KEY || '').trim()
const privateKey = (process.env.IMAGEKIT_PRIVATE_KEY || '').trim()
const urlEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT || '').trim()

const missing = []
if (!ownerEmail) missing.push('OWNER_EMAIL')
if (!ownerPassword) missing.push('OWNER_PASSWORD_PLAIN')
if (!publicKey) missing.push('IMAGEKIT_PUBLIC_KEY')
if (!privateKey) missing.push('IMAGEKIT_PRIVATE_KEY')
if (!urlEndpoint) missing.push('IMAGEKIT_URL_ENDPOINT')

if (missing.length > 0) {
  console.error(
    `Cannot run live photo upload test. Missing environment variable(s): ${missing.join(', ')}\n` +
      'Set the missing variables in .env.local (for IMAGEKIT_*) and PowerShell ($env:OWNER_PASSWORD_PLAIN) and retry.'
  )
  process.exit(1)
}

// 1x1 transparent PNG in memory (67 bytes)
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const pngBuffer = Buffer.from(TINY_PNG_BASE64, 'base64')

const { default: app } = await import('../server/app.js')
const { closePool } = await import('../server/db.js')

const server = app.listen(0, '127.0.0.1')
await new Promise((resolve) => server.once('listening', resolve))
const { port } = server.address()
const baseUrl = `http://127.0.0.1:${port}`

let uploadedFileId = null

try {
  // 1. Login
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
  })
  assert.equal(loginRes.status, 200, `Login failed with status ${loginRes.status}`)

  const rawCookie = loginRes.headers.get('set-cookie') || ''
  const authCookie = rawCookie.split(';')[0]
  assert.ok(authCookie.startsWith('auth_token='), 'Expected auth_token cookie')
  console.log('PASS: Authenticated owner session')

  // 2. Disallowed contentType rejected with 400
  const badTypeRes = await fetch(`${baseUrl}/api/uploads/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
    body: JSON.stringify({ contentType: 'image/gif', size: pngBuffer.length }),
  })
  assert.equal(badTypeRes.status, 400, `Expected 400 for image/gif, got ${badTypeRes.status}`)
  console.log('PASS: Disallowed contentType rejected with 400')

  // 3. Request signed upload params for PNG
  const signRes = await fetch(`${baseUrl}/api/uploads/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
    body: JSON.stringify({ contentType: 'image/png', size: pngBuffer.length }),
  })
  assert.equal(signRes.status, 200, `Sign failed with status ${signRes.status}`)
  const signText = await signRes.text()
  assert.ok(!signText.includes(privateKey), 'Private key must NEVER appear in /api/uploads/sign response')

  const signData = JSON.parse(signText).data
  assert.ok(signData.token && signData.expire && signData.signature)
  assert.equal(signData.publicKey, publicKey)
  assert.equal(signData.folder, '/garment-photos')
  console.log('PASS: Signed upload parameters received without private key')

  // 4. Upload directly to ImageKit
  const formData = new FormData()
  formData.append('file', new Blob([pngBuffer], { type: 'image/png' }), 'smoke-test.png')
  formData.append('fileName', `smoke-test-${crypto.randomUUID()}.png`)
  formData.append('publicKey', signData.publicKey)
  formData.append('token', signData.token)
  formData.append('expire', String(signData.expire))
  formData.append('signature', signData.signature)
  formData.append('useUniqueFileName', 'true')
  formData.append('folder', signData.folder)

  const ikRes = await fetch(signData.uploadUrl, {
    method: 'POST',
    body: formData,
  })
  const ikPayload = await ikRes.json()
  assert.equal(ikRes.status, 200, `ImageKit upload failed: ${JSON.stringify(ikPayload)}`)
  assert.ok(ikPayload.url && ikPayload.fileId)
  uploadedFileId = ikPayload.fileId
  console.log(`PASS: Uploaded tiny PNG to ImageKit (fileId=${uploadedFileId})`)

  // 5. Fetch original URL and compare bytes
  const fetchOrig = await fetch(ikPayload.url)
  assert.equal(fetchOrig.status, 200)
  const fetchedBytes = Buffer.from(await fetchOrig.arrayBuffer())
  assert.equal(Buffer.compare(fetchedBytes, pngBuffer), 0, 'Downloaded bytes must match uploaded PNG')
  console.log('PASS: Fetched original URL and verified exact byte match')

  // 6. Fetch with width transformation and confirm an image comes back
  const transformedUrl = `${ikPayload.url}?tr=w-480,f-auto,q-80`
  const fetchTr = await fetch(transformedUrl)
  assert.equal(fetchTr.status, 200)
  const trType = fetchTr.headers.get('content-type') || ''
  assert.ok(trType.startsWith('image/'), `Expected image/* content-type, got ${trType}`)
  console.log(`PASS: Fetched transformed URL (${trType})`)
} finally {
  if (uploadedFileId) {
    try {
      const ikClient = new ImageKit({ privateKey })
      await ikClient.files.delete(uploadedFileId)
      console.log(`CLEANUP: Deleted test file from ImageKit (${uploadedFileId})`)
    } catch (delErr) {
      console.error('CLEANUP ERROR deleting test file from ImageKit:', delErr.message)
      process.exitCode = 1
    }
  }
  await new Promise((resolve) => server.close(resolve))
  await closePool()
}
