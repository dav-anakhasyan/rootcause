import { describe, expect, it } from 'vitest'
import { createRateLimiter } from './rateLimit.js'

describe('createRateLimiter', () => {
  it('allows up to the limit, blocks the next, resets after the window, keeps keys independent', () => {
    let t = 0
    const limit = createRateLimiter({ limit: 2, windowMs: 10_000, now: () => t })

    expect(limit('a').ok).toBe(true)
    expect(limit('a').ok).toBe(true)
    const blocked = limit('a')
    expect(blocked.ok).toBe(false)
    expect(blocked.retryAfterSec).toBeGreaterThan(0)

    expect(limit('b').ok).toBe(true)

    t = 10_000
    expect(limit('a').ok).toBe(true)
  })
})
