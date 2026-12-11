import { describe, expect, it } from 'vitest'
import { linearAlgebra } from '../courses/linearAlgebra'
import { algebra } from '../courses/algebra'
import { classFromResults, simulateClass } from './classroom'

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

describe('real class', () => {
  it('aggregates students who all miss the same concept', () => {
    const course = linearAlgebra
    const missesDet = course.questions.map((q) => ({ questionId: q.id, correct: !q.concepts.includes('det') }))
    const allRight = course.questions.map((q) => ({ questionId: q.id, correct: true }))
    const cls = classFromResults(course, [
      { name: 'A', answers: missesDet },
      { name: 'B', answers: missesDet },
      { name: 'C', answers: allRight },
    ])
    expect(cls.students).toHaveLength(3)
    expect(cls.simulated).toBe(false)
    expect(cls.causes.length).toBeGreaterThan(0)
  })
})
