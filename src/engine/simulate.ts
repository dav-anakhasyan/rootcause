/**
 * Simulated students for offline evaluation.
 * Each student has a hidden mastery state sampled from a prerequisite Bayesian network,
 * answers questions via the DINA model, and has known ground-truth root gaps.
 * We then measure how often each diagnostic strategy names a true root gap.
 */
import { DiagnosticModel, topoOrder } from './model'
import type { Course, ModelParams } from './types'

export type Rng = () => number

/** Small deterministic PRNG so experiments are reproducible. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Student {
  mastered: Set<string>
  rootGaps: Set<string>
}

export function sampleStudent(course: Course, p: ModelParams, rng: Rng): Student {
  const byId = new Map(course.concepts.map((c) => [c.id, c]))
  const mastered = new Set<string>()
  for (const id of topoOrder(course)) {
    const c = byId.get(id)!
    const pm =
      c.prereqs.length === 0
        ? p.pRoot
        : c.prereqs.every((x) => mastered.has(x))
          ? p.pGivenPrereqs
          : p.pWithoutPrereqs
    if (rng() < pm) mastered.add(id)
  }
  const rootGaps = new Set(
    course.concepts
      .filter((c) => !mastered.has(c.id) && c.prereqs.every((x) => mastered.has(x)))
      .map((c) => c.id),
  )
  return { mastered, rootGaps }
}

export function answers(course: Course, s: Student, p: ModelParams, rng: Rng): Map<string, boolean> {
  const out = new Map<string, boolean>()
  for (const q of course.questions) {
    const eta = q.concepts.every((c) => s.mastered.has(c))
    out.set(q.id, rng() < (eta ? 1 - p.slip : p.guess))
  }
  return out
}

export type Strategy = 'bayes-adaptive' | 'bayes-random' | 'most-missed'

export const STRATEGY_LABEL: Record<Strategy, string> = {
  'bayes-adaptive': 'RootCause (Bayesian + adaptive)',
  'bayes-random': 'Bayesian, random question order',
  'most-missed': 'Baseline: most-missed topic',
}

function shuffled<T>(xs: T[], rng: Rng): T[] {
  const a = xs.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Returns the predicted top root gap after each of 1..budget questions. */
export function runStrategy(
  strategy: Strategy,
  course: Course,
  modelParams: ModelParams,
  responses: Map<string, boolean>,
  budget: number,
  rng: Rng,
): string[] {
  const predictions: string[] = []
  const randomOrder = shuffled(course.questions.map((q) => q.id), rng)
  if (strategy === 'most-missed') {
    const asked = new Map<string, number>()
    const wrong = new Map<string, number>()
    const qById = new Map(course.questions.map((q) => [q.id, q]))
    for (let t = 0; t < budget; t++) {
      const q = qById.get(randomOrder[t])!
      for (const c of q.concepts) {
        asked.set(c, (asked.get(c) ?? 0) + 1)
        if (!responses.get(q.id)) wrong.set(c, (wrong.get(c) ?? 0) + 1)
      }
      let best = course.concepts[0].id
      let bestScore = -1
      for (const c of course.concepts) {
        const a = asked.get(c.id) ?? 0
        const w = wrong.get(c.id) ?? 0
        const score = a === 0 ? 0 : w / a + w * 1e-3 // error rate, ties broken by error count
        if (score > bestScore) [best, bestScore] = [c.id, score]
      }
      predictions.push(best)
    }
    return predictions
  }

  const model = new DiagnosticModel(course, modelParams)
  const asked = new Set<string>()
  for (let t = 0; t < budget; t++) {
    const id = strategy === 'bayes-adaptive' ? model.nextQuestion(asked)!.id : randomOrder[t]
    asked.add(id)
    model.observe(id, responses.get(id)!)
    const r = model.rootGapProbability()
    predictions.push(Object.keys(r).reduce((a, b) => (r[b] > r[a] ? b : a)))
  }
  return predictions
}

export interface ExperimentResult {
  budgets: number[]
  /** accuracy[strategy][k] = share of students whose top prediction after budgets[k] questions is a true root gap. */
  accuracy: Record<Strategy, number[]>
  students: number
}

export function runExperiment(opts: {
  course: Course
  modelParams: ModelParams
  trueParams: ModelParams
  students: number
  budget: number
  seed: number
  strategies?: Strategy[]
}): ExperimentResult {
  const strategies = opts.strategies ?? (['bayes-adaptive', 'bayes-random', 'most-missed'] as Strategy[])
  const rng = mulberry32(opts.seed)
  const hits = Object.fromEntries(strategies.map((s) => [s, new Array(opts.budget).fill(0)])) as Record<
    Strategy,
    number[]
  >
  let n = 0
  while (n < opts.students) {
    const student = sampleStudent(opts.course, opts.trueParams, rng)
    if (student.rootGaps.size === 0) continue // nothing to diagnose
    n++
    const resp = answers(opts.course, student, opts.trueParams, rng)
    for (const s of strategies) {
      const preds = runStrategy(s, opts.course, opts.modelParams, resp, opts.budget, rng)
      preds.forEach((p, k) => {
        if (student.rootGaps.has(p)) hits[s][k]++
      })
    }
  }
  return {
    budgets: Array.from({ length: opts.budget }, (_, k) => k + 1),
    accuracy: Object.fromEntries(strategies.map((s) => [s, hits[s].map((x) => x / n)])) as Record<
      Strategy,
      number[]
    >,
    students: n,
  }
}
