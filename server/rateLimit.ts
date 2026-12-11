/**
 * Fixed-window, in-memory limiter keyed by string. Per-instance best effort only:
 * each serverless instance keeps its own counts, so the real ceiling is limit x instances.
 */
export function createRateLimiter(opts: { limit: number; windowMs: number; now?: () => number }) {
  const now = opts.now ?? Date.now
  const hits = new Map<string, { count: number; resetAt: number }>()

  return (key: string): { ok: boolean; retryAfterSec: number } => {
    const t = now()
    for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k)

    let entry = hits.get(key)
    if (!entry) {
      if (hits.size >= 10_000) hits.clear()
      entry = { count: 0, resetAt: t + opts.windowMs }
      hits.set(key, entry)
    }
    if (entry.count >= opts.limit) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - t) / 1000)) }
    }
    entry.count++
    return { ok: true, retryAfterSec: 0 }
  }
}
