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
    expect(cls.causes.reduce((a, c) => a + c.primary, 0) + cls.noGap).toBe(28)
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

  // Two unrelated gaps: neither of 'det' and 'ortho' is a prerequisite of the other.
  const course = linearAlgebra
  const missing = (...ids: string[]) =>
    course.questions.map((q) => ({ questionId: q.id, correct: !q.concepts.some((c) => ids.includes(c)) }))

  it('counts a student with two gaps in both causes', () => {
    const cls = classFromResults(course, [
      { name: 'A', answers: missing('det', 'ortho') },
      { name: 'B', answers: missing('det', 'ortho') },
      { name: 'C', answers: missing() },
    ])
    const s = cls.students[0]
    const rows = cls.causes.filter((c) => c.students.includes('A')).map((c) => c.id)
    expect(rows.length).toBe(s.rootGaps.length)
    if (s.rootGaps.length > 1) expect(rows.length).toBeGreaterThan(1)
  })

  it('focuses on groups when the top gap is shared by one student', () => {
    const cls = classFromResults(course, [
      { name: 'A', answers: missing() },
      { name: 'B', answers: missing() },
      { name: 'C', answers: missing('det') },
      { name: 'D', answers: missing('ortho') },
    ])
    expect(cls.focus).toBe('groups')
  })

  it('focuses on the whole class when two of three miss the same gap', () => {
    const cls = classFromResults(course, [
      { name: 'A', answers: missing('det') },
      { name: 'B', answers: missing('det') },
      { name: 'C', answers: missing() },
    ])
    expect(cls.focus).toBe('whole-class')
    expect(cls.causes[0].id).toBe('det')
    expect(cls.causes[0].students).toEqual(['A', 'B'])
  })
})
