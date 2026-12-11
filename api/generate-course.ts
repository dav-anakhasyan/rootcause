import { ApiError, GoogleGenAI } from '@google/genai'
import { generateCourse, NotesError } from '../server/generateCourse.js'
import { createRateLimiter } from '../server/rateLimit.js'

export const config = { maxDuration: 300 }

const MAX_BODY_BYTES = 200_000
const limit = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 })

/** POST { notes: string } -> Course JSON */
export async function POST(request: Request): Promise<Response> {
  const declared = request.headers.get('content-length')
  if (declared && Number(declared) > MAX_BODY_BYTES)
    return Response.json({ error: 'These notes are too long. Paste one chapter at a time.' }, { status: 413 })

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

  let notes: unknown
  try {
    notes = (await request.json())?.notes
  } catch {
    return Response.json({ error: 'Expected JSON body { notes }' }, { status: 400 })
  }
  if (typeof notes !== 'string') return Response.json({ error: 'Missing "notes"' }, { status: 400 })
  // Only an explicit app key is used.
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return Response.json({ error: 'The note reader is not configured yet. Try the demo course.' }, { status: 503 })

  try {
    return Response.json(await generateCourse(notes, new GoogleGenAI({ apiKey })))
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
