import { describe, expect, it } from 'vitest'
import { linearAlgebra } from '../courses/linearAlgebra'
import { algebra } from '../courses/algebra'
import { DiagnosticModel, topoOrder } from './model'
import { DEFAULT_POLICY, diagnose, stopReason } from './diagnosis'
import { runExperiment } from './simulate'
import { DEFAULT_PARAMS, type Course } from './types'

const sum = (xs: Iterable<number>) => [...xs].reduce((a, b) => a + b, 0)

describe.each([linearAlgebra, algebra])('course data: $title', (course) => {
  it('is a valid DAG with well-formed questions', () => {
    expect(topoOrder(course)).toHaveLength(course.concepts.length)
    const ids = new Set(course.concepts.map((c) => c.id))
    for (const q of course.questions) {
      expect(q.answer).toBeGreaterThanOrEqual(0)
      expect(q.answer).toBeLessThan(q.options.length)
      expect(new Set(q.options).size).toBe(q.options.length)
      q.concepts.forEach((c) => expect(ids.has(c)).toBe(true))
    }
    expect(new Set(course.questions.map((q) => q.id)).size).toBe(course.questions.length)
    for (const c of course.concepts) expect(course.questions.filter((q) => q.concepts.includes(c.id)).length).toBe(3)
  })

  it('answer keys are spread across positions', () => {
    const counts = [0, 0, 0, 0]
    course.questions.forEach((q) => counts[q.answer]++)
    for (const n of counts) expect(n).toBeGreaterThanOrEqual(course.questions.length / 8)
  })
})

describe('course data', () => {

  it('rejects cycles', () => {
    const bad: Course = {
      ...linearAlgebra,
      concepts: [
        { id: 'a', name: 'A', prereqs: ['b'], summary: '', example: '' },
        { id: 'b', name: 'B', prereqs: ['a'], summary: '', example: '' },
      ],
      questions: [],
    }
    expect(() => new DiagnosticModel(bad)).toThrow(/cycle/)
  })
})

describe('DiagnosticModel', () => {
  it('prior and posterior are probability distributions', () => {
    const m = new DiagnosticModel(linearAlgebra)
    expect(sum(m.prior)).toBeCloseTo(1, 9)
    m.observe('de1', false)
    m.observe('v1', true)
    expect(sum(m.posterior)).toBeCloseTo(1, 9)
  })

  it('a wrong answer lowers mastery and a right one raises it', () => {
    const m = new DiagnosticModel(linearAlgebra)
    const before = m.mastery().det
    m.observe('de1', false)
    expect(m.mastery().det).toBeLessThan(before)
    const m2 = new DiagnosticModel(linearAlgebra)
    m2.observe('de1', true)
    expect(m2.mastery().det).toBeGreaterThan(before)
  })

  it('failing a downstream concept raises suspicion on its prerequisites', () => {
    const m = new DiagnosticModel(linearAlgebra)
    const before = m.mastery().det
    m.observe('e1', false)
    m.observe('e2', false)
    expect(m.mastery().det).toBeLessThan(before)
  })

  it('information gain is non-negative and shrinks for already-answered concepts', () => {
    const m = new DiagnosticModel(linearAlgebra)
    for (const q of linearAlgebra.questions) expect(m.informationGain(q.id)).toBeGreaterThanOrEqual(0)
    const g0 = m.informationGain('de2')
    m.observe('de1', true)
    m.observe('de3', true)
    expect(m.informationGain('de2')).toBeLessThan(g0)
  })

  it('finds a planted fractions gap in the algebra course', () => {
    const missing = new Set(['fractions', 'linear', 'ratios', 'slope', 'systems', 'quadratic'])
    const m = new DiagnosticModel(algebra)
    const asked = new Set<string>()
    while (!stopReason(m, asked, DEFAULT_POLICY)) {
      const q = algebra.questions.find((x) => x.id === m.nextQuestion(asked)!.id)!
      asked.add(q.id)
      m.observe(q.id, !q.concepts.some((c) => missing.has(c)))
    }
    expect(diagnose(m).rootGaps[0]).toBe('fractions')
  })

  it('finds the planted root cause in an adaptive session', () => {
    // Student is missing Determinants, and therefore everything built on it.
    const missing = new Set(['det', 'inverse', 'eigen', 'diag'])
    const m = new DiagnosticModel(linearAlgebra)
    const asked = new Set<string>()
    while (!stopReason(m, asked, DEFAULT_POLICY)) {
      const q = linearAlgebra.questions.find((x) => x.id === m.nextQuestion(asked)!.id)!
      asked.add(q.id)
      m.observe(q.id, !q.concepts.some((c) => missing.has(c)))
    }
    const d = diagnose(m)
    expect(d.rootGaps[0]).toBe('det')
    expect(d.blocked).toEqual(expect.arrayContaining(['eigen']))
    expect(d.path[0]).toBe('det')
    expect(asked.size).toBeLessThanOrEqual(DEFAULT_POLICY.maxQuestions)
  })
})

describe('simulation', () => {
  it('Bayesian adaptive diagnosis beats the most-missed-topic baseline', () => {
    const res = runExperiment({
      course: linearAlgebra,
      modelParams: DEFAULT_PARAMS,
      trueParams: DEFAULT_PARAMS,
      students: 150,
      budget: 10,
      seed: 7,
    })
    const k = 9 // after 10 questions
    expect(res.accuracy['bayes-adaptive'][k]).toBeGreaterThan(res.accuracy['most-missed'][k])
  })
})
