import { ClassError } from '../server/classes.js'
import { getClassStore } from '../server/classStore.js'
import { createRateLimiter } from '../server/rateLimit.js'
import {
  addClassFor,
  createClassFor,
  listClassFor,
  login,
  logout,
  me,
  removeClassFor,
  requestReset,
  resetPassword,
  resetWithToken,
  signup,
} from '../server/teachers.js'
import { emailConfigured, sendEmail } from '../server/email.js'

// Large enough for a class that carries its own course (up to about 200 KB of course JSON).
const MAX_BODY_BYTES = 260_000
const MINUTE = 60_000
const limits = {
  signup: createRateLimiter({ limit: 20, windowMs: 60 * MINUTE }),
  loginIp: createRateLimiter({ limit: 30, windowMs: 10 * MINUTE }),
  loginUser: createRateLimiter({ limit: 10, windowMs: 10 * MINUTE }),
  // Per username from any address, so changing IPs does not allow unlimited password guesses.
  loginAnyIp: createRateLimiter({ limit: 50, windowMs: 10 * MINUTE }),
  reset: createRateLimiter({ limit: 10, windowMs: 10 * MINUTE }),
  other: createRateLimiter({ limit: 600, windowMs: 10 * MINUTE }),
}

const ACTIONS = ['signup', 'login', 'reset-password', 'request-reset', 'reset-with-token', 'logout', 'me', 'create-class', 'add-class', 'list-class', 'remove-class'] as const

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

/** Rate limit for one request. Login also counts per IP+username, so one name cannot be guessed from many IPs cheaply. */
function checkLimit(action: string, body: Record<string, unknown>, ip: string): { ok: boolean; retryAfterSec: number } {
  if (action === 'signup') return limits.signup(ip)
  if (action === 'reset-password') {
    // Guessing a recovery code is only useful per account, so count per IP and username together.
    const name = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
    return limits.reset(`${ip}|reset|${name}`)
  }
  if (action === 'login') {
    const byIp = limits.loginIp(ip)
    if (!byIp.ok) return byIp
    const name = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
    const byUser = limits.loginUser(`${ip}|${name}`)
    if (!byUser.ok) return byUser
    return limits.loginAnyIp(`any|${name}`)
  }
  return limits.other(ip)
}

/**
 * All requests: POST { action, token?, ... }. The token is the session token from signup or login.
 * signup       { username, password }              -> { token, username }
 * login        { username, password }              -> { token, username }
 * reset-password { username, recoveryCode, password } -> { token, username, recoveryCode }
 * logout       { token }                           -> { ok: true }
 * me           { token }                           -> { username, classes: [{ code, name, course }] }
 * create-class { token, name, course }             -> { code, name, course }
 * add-class    { token, code, key }                -> { code, name, course }
 * list-class   { token, code }                     -> { name, course, createdAt, submissions }
 * remove-class { token, code }                     -> { ok: true }
 * Errors: { error } with the status shown in the handler.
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

  const action = (ACTIONS as readonly unknown[]).includes(body.action) ? (body.action as string) : null
  if (!action) return json({ error: 'Unknown action.' }, 400)

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  const verdict = checkLimit(action, body, ip)
  if (!verdict.ok)
    return Response.json(
      { error: 'Too many requests from this network. Try again in a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(verdict.retryAfterSec), 'Cache-Control': 'no-store' } },
    )

  try {
    const store = getClassStore()
    switch (action) {
      case 'signup':
        return json(await signup(store, { username: body.username, password: body.password, email: body.email }))
      case 'login':
        return json(await login(store, { username: body.username, password: body.password }))
      case 'request-reset': {
        if (!emailConfigured()) return json({ error: 'Email reset is not set up yet. Use your recovery code.' }, 503)
        const origin = process.env.APP_URL || `https://${request.headers.get('host') ?? 'localhost'}`
        return json(
          await requestReset(store, { username: body.username, email: body.email, baseUrl: origin }, sendEmail),
        )
      }
      case 'reset-with-token':
        return json(await resetWithToken(store, { token: body.token, password: body.password }))
      case 'reset-password':
        return json(
          await resetPassword(store, {
            username: body.username,
            recoveryCode: body.recoveryCode,
            password: body.password,
          }),
        )
      case 'logout':
        return json(await logout(store, body.token))
      case 'me':
        return json(await me(store, body.token))
      case 'create-class':
        return json(await createClassFor(store, body.token, { name: body.name, course: body.course, courseData: body.courseData }))
      case 'add-class':
        return json(await addClassFor(store, body.token, { code: body.code, key: body.key }))
      case 'list-class':
        return json(await listClassFor(store, body.token, { code: body.code }))
      case 'remove-class':
        return json(await removeClassFor(store, body.token, { code: body.code }))
    }
  } catch (err) {
    if (err instanceof ClassError) return json({ error: err.message }, err.status)
    // Email refusals are explained to the teacher (Resend's reason, never the key).
    if (action === 'request-reset' && err instanceof Error && err.message.startsWith('Email could not be sent'))
      return json({ error: err.message }, 502)
    console.error(err)
    return json({ error: 'Something went wrong. Try again in a minute.' }, 500)
  }
  return json({ error: 'Unknown action.' }, 400)
}
