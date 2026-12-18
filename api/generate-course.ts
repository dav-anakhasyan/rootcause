import { ApiError, GoogleGenAI } from '@google/genai'
import { ALLOWED_FILE_TYPES, generateCourse, MAX_FILE_BYTES, NotesError, type NotesFile } from '../server/generateCourse.js'
import { createRateLimiter } from '../server/rateLimit.js'

export const config = { maxDuration: 300 }

const MAX_BODY_BYTES = 4_200_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const limit = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 })

/** POST { notes: string, file?: { mimeType, data (base64) } } -> Course JSON */
export async function POST(request: Request): Promise<Response> {
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'POST' } })
  const declared = request.headers.get('content-length')
  if (declared && Number(declared) > MAX_BODY_BYTES)
    return Response.json({ error: 'This upload is too large. PDFs and photos can be up to 3 MB.' }, { status: 413 })

  const origin = request.headers.get('origin')
  if (origin) {
    let originHost: string
    try {
      originHost = new URL(origin).host
    } catch {
      return Response.json({ error: 'Forbidden' }, { status: 403 })
    }
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host
    if (originHost !== host) return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  const verdict = limit(ip)
  if (!verdict.ok)
    return Response.json(
      { error: 'You have built several maps in a row. Try again in a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(verdict.retryAfterSec) } },
    )

  let body: { notes?: unknown; file?: unknown } | null
  try {
    // The header can be missing (chunked upload), so the real size is checked too.
    const raw = await request.text()
    if (raw.length > MAX_BODY_BYTES) return Response.json({ error: 'This upload is too large. PDFs and photos can be up to 3 MB.' }, { status: 413 })
    body = JSON.parse(raw)
  } catch {
    return Response.json({ error: 'Expected JSON body { notes }' }, { status: 400 })
  }
  const notes = body?.notes ?? ''
  if (typeof notes !== 'string') return Response.json({ error: 'Missing "notes"' }, { status: 400 })

  const unsupported = 'Unsupported file. Upload a PDF or a photo (PNG, JPEG, WebP).'
  const rawFile = body?.file as { mimeType?: unknown; data?: unknown } | undefined | null
  let file: NotesFile | undefined
  if (rawFile !== undefined && rawFile !== null) {
    const { mimeType, data } = rawFile
    if (
      typeof mimeType !== 'string' ||
      !ALLOWED_FILE_TYPES.includes(mimeType) ||
      typeof data !== 'string' ||
      !BASE64.test(data)
    )
      return Response.json({ error: unsupported }, { status: 400 })
    if (Math.floor((data.length * 3) / 4) > MAX_FILE_BYTES)
      return Response.json({ error: 'This upload is too large. PDFs and photos can be up to 3 MB.' }, { status: 413 })
    file = { mimeType, data }
  }

  // Only an explicit app key is used.
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return Response.json({ error: 'The note reader is not configured yet. Try the demo course.' }, { status: 503 })

  try {
    // One attempt per call, so retries are handled once, in withRetry (only for fast 503/500
    // errors). Text notes usually finish in 1-2 minutes; a PDF or photo takes longer to read.
    // Both caps stay under the 300 s function limit in config.
    const timeout = file ? 240_000 : 150_000
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout, retryOptions: { attempts: 1 } } })
    return Response.json(await generateCourse(notes, ai, file))
  } catch (err) {
    if (err instanceof NotesError) return Response.json({ error: err.message }, { status: 422 })
    if (err instanceof ApiError && err.status === 429)
      return Response.json({ error: 'Too many people are building maps right now. Try again in a minute.' }, { status: 429 })
    if (err instanceof ApiError && (err.status === 401 || err.status === 403 || (err.status === 400 && err.message.includes('API key')))) {
      console.error('Gemini auth failed: check GEMINI_API_KEY')
      return Response.json({ error: 'The note reader is not configured yet. Try the demo course.' }, { status: 503 })
    }
    if (err instanceof ApiError) {
      console.error('Gemini API error', err.status, err.message)
      return Response.json({ error: 'The note reader is unavailable right now. Try again shortly.' }, { status: 502 })
    }
    console.error(err)
    return Response.json({ error: 'Something went wrong while building your map.' }, { status: 500 })
  }
}
