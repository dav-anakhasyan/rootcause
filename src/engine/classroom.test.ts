import { describe, expect, it } from 'vitest'
import { linearAlgebra } from '../courses/linearAlgebra'
import { algebra } from '../courses/algebra'
import { simulateClass } from './classroom'

describe('class view', () => {
  it.each([
    [linearAlgebra, 'det'],
    [algebra, 'fractions'],
  ] as const)('surfaces the planted weak lecture as the top root cause (%#)', (course, weak) => {
    const cls = simulateClass(course, { weak, seed: 1 })
    expect(cls.students).toHaveLength(28)
    expect(cls.causes[0].id).toBe(weak)
    expect(cls.causes.reduce((a, c) => a + c.count, 0) + cls.noGap).toBe(28)
    expect(cls.agreement).toBeGreaterThan(0.7)
  })
})
