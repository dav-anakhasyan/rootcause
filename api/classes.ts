import { ClassError, classInfo, createClass, listClass, NO_CLASS, submit } from '../server/classes.js'
import { getClassStore } from '../server/classStore.js'
import { createRateLimiter } from '../server/rateLimit.js'

const MAX_BODY_BYTES = 10_000
const limits = {
  create: createRateLimiter({ limit: 30, windowMs: 10 * 60_000 }),
  submit: createRateLimiter({ limit: 300, windowMs: 10 * 60_000 }),
  read: createRateLimiter({ limit: 600, windowMs: 10 * 60_000 }),
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * POST { action: 'create', name, course } -> { code, key, name, course }   (key shown once)
 * POST { action: 'info', code }           -> { name, course }
 * POST { action: 'submit', code, name, studentCode } -> { ok: true }
 * POST { action: 'list', code, key }      -> { name, course, createdAt, submissions: [{ name, studentCode, at }] }
 * Errors: { error } with the status shown above.
 */
export async function POST(request: Request): Promise<Response> {
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'POST' } })
  const declared = request.headers.get('content-length')
  if (declared && Number(declared) > MAX_BODY_BYTES) return json({ error: 'This request is too large.' }, 413)

  const origin = request.headers.get('origin')
  if (origin) {
    let originHost: string
    try {
      originHost = new URL(origin).host
    } catch {
      return json({ error: 'Forbidden' }, 403)
    }
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host
    if (originHost !== host) return json({ error: 'Forbidden' }, 403)
  }

  let body: Record<string, unknown> | null
  try {
    // The header can be missing (chunked upload), so the real size is checked too.
    const raw = await request.text()
    if (raw.length > MAX_BODY_BYTES) return json({ error: 'This request is too large.' }, 413)
    body = JSON.parse(raw)
  } catch {
    return json({ error: 'Expected JSON body { action, ... }' }, 400)
  }
  if (typeof body !== 'object' || body === null) return json({ error: 'Expected JSON body { action, ... }' }, 400)

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  const limiter =
    body.action === 'create' ? limits.create
    : body.action === 'submit' ? limits.submit
    : body.action === 'info' || body.action === 'list' ? limits.read
    : null
  if (!limiter) return json({ error: 'Unknown action.' }, 400)
  const verdict = limiter(ip)
  if (!verdict.ok)
    return Response.json(
      { error: 'Too many requests from this network. Try again in a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(verdict.retryAfterSec), 'Cache-Control': 'no-store' } },
    )

  try {
    const store = getClassStore()
    switch (body.action) {
      case 'create':
        return json(await createClass(store, { name: body.name, course: body.course }))
      case 'info': {
        const info = await classInfo(store, body.code)
        if (!info) return json({ error: NO_CLASS }, 404)
        return json(info)
      }
      case 'submit':
        return json(await submit(store, { code: body.code, name: body.name, studentCode: body.studentCode }))
      case 'list':
        return json(await listClass(store, { code: body.code, key: body.key }))
    }
  } catch (err) {
    if (err instanceof ClassError) return json({ error: err.message }, err.status)
    console.error(err)
    return json({ error: 'Something went wrong. Try again in a minute.' }, 500)
  }
  return json({ error: 'Unknown action.' }, 400)
}
