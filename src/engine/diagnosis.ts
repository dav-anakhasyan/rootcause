import { DiagnosticModel, topoOrder } from './model'
import type { Course } from './types'

export interface StopPolicy {
  minQuestions: number
  maxQuestions: number
  /** Stop when the best remaining question is worth less than this many bits. */
  minGain: number
  /** Stop when every concept is known (mastered or not) with at least this probability. */
  confidence: number
}

export const DEFAULT_POLICY: StopPolicy = {
  minQuestions: 6,
  maxQuestions: 15,
  minGain: 0.03,
  confidence: 0.9,
}

export type StopReason = 'confident' | 'budget' | 'exhausted' | null

export function stopReason(model: DiagnosticModel, asked: Set<string>, policy = DEFAULT_POLICY): StopReason {
  if (asked.size >= policy.maxQuestions) return 'budget'
  const next = model.nextQuestion(asked)
  if (!next) return 'exhausted'
  if (asked.size < policy.minQuestions) return null
  const certain = Object.values(model.mastery()).every((m) => Math.max(m, 1 - m) >= policy.confidence)
  if (certain) return 'confident'
  if (next.gain < policy.minGain) return 'exhausted'
  return null
}

export function descendants(course: Course, id: string): Set<string> {
  const out = new Set<string>()
  const stack = [id]
  while (stack.length) {
    const cur = stack.pop()!
    for (const c of course.concepts) {
      if (c.prereqs.includes(cur) && !out.has(c.id)) {
        out.add(c.id)
        stack.push(c.id)
      }
    }
  }
  return out
}

export interface Evidence {
  directAsked: number
  directWrong: number
  /** Wrong answers on concepts that build on this one — symptoms explained by this gap. */
  downstreamWrong: number
  downstreamConcepts: string[]
}

export interface Diagnosis {
  mastery: Record<string, number>
  rootGapProbability: Record<string, number>
  /** Concepts that are most likely the root cause, best first. */
  rootGaps: string[]
  /** Not mastered, but only because a prerequisite is missing. */
  blocked: string[]
  mastered: string[]
  /** Study order: root gaps first, then what they unlock (topological). */
  path: string[]
  evidence: Record<string, Evidence>
  questionsAsked: number
}

export function diagnose(model: DiagnosticModel): Diagnosis {
  const { course } = model
  const mastery = model.mastery()
  const rootGapProbability = model.rootGapProbability()
  const order = topoOrder(course)
  const qById = new Map(course.questions.map((q) => [q.id, q]))

  let rootGaps = order
    .filter((id) => rootGapProbability[id] >= 0.5)
    .sort((a, b) => rootGapProbability[b] - rootGapProbability[a])
  if (rootGaps.length === 0) {
    // No confident root gap: surface the single most likely one if it is plausible at all.
    const best = order.reduce((a, b) => (rootGapProbability[b] > rootGapProbability[a] ? b : a))
    if (rootGapProbability[best] >= 0.3) rootGaps = [best]
  }
  const rootSet = new Set(rootGaps)
  const blocked = order.filter((id) => !rootSet.has(id) && mastery[id] < 0.5)
  const mastered = order.filter((id) => mastery[id] >= 0.8)
  const path = order.filter((id) => rootSet.has(id) || blocked.includes(id))

  const evidence: Record<string, Evidence> = {}
  for (const id of rootGaps) {
    const down = descendants(course, id)
    const e: Evidence = { directAsked: 0, directWrong: 0, downstreamWrong: 0, downstreamConcepts: [] }
    const downSeen = new Set<string>()
    for (const o of model.observations) {
      const q = qById.get(o.questionId)!
      if (q.concepts.includes(id)) {
        e.directAsked++
        if (!o.correct) e.directWrong++
      } else if (!o.correct && q.concepts.some((c) => down.has(c))) {
        e.downstreamWrong++
        q.concepts.filter((c) => down.has(c)).forEach((c) => downSeen.add(c))
      }
    }
    e.downstreamConcepts = order.filter((c) => downSeen.has(c))
    evidence[id] = e
  }

  return {
    mastery,
    rootGapProbability,
    rootGaps,
    blocked,
    mastered,
    path,
    evidence,
    questionsAsked: model.observations.length,
  }
}
