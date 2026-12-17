import { ApiError } from '@google/genai'
import { describe, expect, it } from 'vitest'
import { withRetry } from './generateCourse.js'

const apiError = (status: number) => new ApiError({ message: `status ${status}`, status })
const instant = [0, 0]

describe('withRetry', () => {
  it('returns the first success without retrying', async () => {
    let calls = 0
    const value = await withRetry(async () => ++calls, instant)
    expect(value).toBe(1)
    expect(calls).toBe(1)
  })

  it('retries a 503 overload and then succeeds', async () => {
    let calls = 0
    const value = await withRetry(async () => {
      calls++
      if (calls < 3) throw apiError(503)
      return 'ok'
    }, instant)
    expect(value).toBe('ok')
    expect(calls).toBe(3)
  })

  it('gives up after the last retry and rethrows the 503', async () => {
    let calls = 0
    await expect(
      withRetry(async () => {
        calls++
        throw apiError(503)
      }, instant),
    ).rejects.toMatchObject({ status: 503 })
    expect(calls).toBe(3)
  })

  it('does not retry quota (429) or bad key (403) errors', async () => {
    for (const status of [429, 403]) {
      let calls = 0
      await expect(
        withRetry(async () => {
          calls++
          throw apiError(status)
        }, instant),
      ).rejects.toMatchObject({ status })
      expect(calls).toBe(1)
    }
  })
})
