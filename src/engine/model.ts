import { DEFAULT_PARAMS, type Course, type ModelParams, type Observation } from './types.js'

export const MAX_CONCEPTS = 16

/** Binary entropy in bits. */
export function h(p: number): number {
  if (p <= 0 || p >= 1) return 0
  return -p * Math.log2(p) - (1 - p) * Math.log2(1 - p)
}

/** Kahn topological sort; throws on cycles or unknown prerequisites. */
export function topoOrder(course: Course): string[] {
  const ids = new Set(course.concepts.map((c) => c.id))
  const indeg = new Map<string, number>()
  const children = new Map<string, string[]>()
  for (const c of course.concepts) {
    indeg.set(c.id, c.prereqs.length)
    for (const p of c.prereqs) {
      if (!ids.has(p)) throw new Error(`Unknown prerequisite "${p}" of "${c.id}"`)
      children.set(p, [...(children.get(p) ?? []), c.id])
    }
  }
  const queue = course.concepts.filter((c) => c.prereqs.length === 0).map((c) => c.id)
  const out: string[] = []
  while (queue.length) {
    const id = queue.shift()!
    out.push(id)
    for (const ch of children.get(id) ?? []) {
      indeg.set(ch, indeg.get(ch)! - 1)
      if (indeg.get(ch) === 0) queue.push(ch)
    }
  }
  if (out.length !== course.concepts.length) throw new Error('Prerequisite graph has a cycle')
  return out
}

/**
 * Exact Bayesian inference over all 2^n joint mastery states.
 * State s is a bitmask: bit i = 1 means concept i is mastered.
 */
export class DiagnosticModel {
  readonly n: number
  readonly ids: string[]
  readonly index: Map<string, number>
  readonly parentMask: number[]
  readonly prior: Float64Array
  posterior: Float64Array
  readonly observations: Observation[] = []
  private readonly qMask = new Map<string, number>()

  readonly course: Course
  readonly params: ModelParams

  constructor(course: Course, params: ModelParams = DEFAULT_PARAMS) {
    this.course = course
    this.params = params
    if (course.concepts.length > MAX_CONCEPTS) {
      throw new Error(`At most ${MAX_CONCEPTS} concepts are supported (got ${course.concepts.length})`)
    }
    topoOrder(course) // validates the graph
    this.n = course.concepts.length
    this.ids = course.concepts.map((c) => c.id)
    this.index = new Map(this.ids.map((id, i) => [id, i]))
    this.parentMask = course.concepts.map((c) =>
      c.prereqs.reduce((m, p) => m | (1 << this.index.get(p)!), 0),
    )
    for (const q of course.questions) {
      this.qMask.set(q.id, q.concepts.reduce((m, id) => m | (1 << this.bit(id)), 0))
    }
    this.prior = this.computePrior()
    this.posterior = this.prior.slice()
  }

  private bit(id: string): number {
    const i = this.index.get(id)
    if (i === undefined) throw new Error(`Unknown concept "${id}"`)
    return i
  }

  /** P(state) under the prerequisite Bayesian network. */
  private computePrior(): Float64Array {
    const { pRoot, pGivenPrereqs, pWithoutPrereqs } = this.params
    const size = 1 << this.n
    const prior = new Float64Array(size)
    for (let s = 0; s < size; s++) {
      let p = 1
      for (let i = 0; i < this.n; i++) {
        const pm = this.parentMask[i]
        const pi = pm === 0 ? pRoot : (s & pm) === pm ? pGivenPrereqs : pWithoutPrereqs
        p *= s & (1 << i) ? pi : 1 - pi
      }
      prior[s] = p
    }
    return prior
  }

  /** P(correct | state) for question mask `mask`. */
  private likelihood(mask: number, s: number, correct: boolean): number {
    const { slip, guess } = this.params
    const eta = (s & mask) === mask
    if (eta) return correct ? 1 - slip : slip
    return correct ? guess : 1 - guess
  }

  observe(questionId: string, correct: boolean): void {
    const mask = this.qMask.get(questionId)
    if (mask === undefined) throw new Error(`Unknown question "${questionId}"`)
    let z = 0
    const post = this.posterior
    for (let s = 0; s < post.length; s++) {
      post[s] *= this.likelihood(mask, s, correct)
      z += post[s]
    }
    for (let s = 0; s < post.length; s++) post[s] /= z
    this.observations.push({ questionId, correct })
  }

  reset(): void {
    this.posterior = this.prior.slice()
    this.observations.length = 0
  }

  /** Marginal P(concept mastered | answers). */
  mastery(): Record<string, number> {
    const m = new Float64Array(this.n)
    const post = this.posterior
    for (let s = 0; s < post.length; s++) {
      const p = post[s]
      if (p === 0) continue
      for (let i = 0; i < this.n; i++) if (s & (1 << i)) m[i] += p
    }
    return Object.fromEntries(this.ids.map((id, i) => [id, m[i]]))
  }

  /**
   * P(concept is a ROOT GAP | answers): not mastered although every prerequisite is mastered.
   * These are the concepts to fix first — gaps further down the graph are only symptoms.
   */
  rootGapProbability(): Record<string, number> {
    const r = new Float64Array(this.n)
    const post = this.posterior
    for (let s = 0; s < post.length; s++) {
      const p = post[s]
      if (p === 0) continue
      for (let i = 0; i < this.n; i++) {
        const pm = this.parentMask[i]
        if (!(s & (1 << i)) && (s & pm) === pm) r[i] += p
      }
    }
    return Object.fromEntries(this.ids.map((id, i) => [id, r[i]]))
  }

  /**
   * Expected information gain (bits) of asking `questionId`, i.e. the mutual information
   * between its answer and the hidden mastery state: H(Y) - E_s[H(Y | s)].
   */
  informationGain(questionId: string): number {
    const mask = this.qMask.get(questionId)!
    const { slip, guess } = this.params
    let pEta = 0
    const post = this.posterior
    for (let s = 0; s < post.length; s++) if ((s & mask) === mask) pEta += post[s]
    const pCorrect = pEta * (1 - slip) + (1 - pEta) * guess
    return h(pCorrect) - (pEta * h(1 - slip) + (1 - pEta) * h(guess))
  }

  /** Unasked question with maximal information gain, or null if none is left. */
  nextQuestion(asked: Set<string>): { id: string; gain: number } | null {
    let best: { id: string; gain: number } | null = null
    for (const q of this.course.questions) {
      if (asked.has(q.id)) continue
      const gain = this.informationGain(q.id)
      if (!best || gain > best.gain + 1e-12) best = { id: q.id, gain }
    }
    return best
  }

  /** Entropy of the joint mastery state in bits (how uncertain the diagnosis still is). */
  entropy(): number {
    let H = 0
    for (const p of this.posterior) if (p > 0) H -= p * Math.log2(p)
    return H
  }
}
