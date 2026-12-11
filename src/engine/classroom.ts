/**
 * Class view: run every student through the same adaptive diagnostic and aggregate the root causes.
 * The demo class is simulated (seeded), with one weak lecture planted, so a teacher sees what the view
 * looks like before real students have taken the diagnostic.
 */
import { DiagnosticModel } from './model'
import { descendants, diagnose, stopReason } from './diagnosis'
import { answers, mulberry32, sampleStudent } from './simulate'
import { DEFAULT_PARAMS, type Course } from './types'

export interface StudentResult {
  name: string
  /** Diagnosed root causes, best first (may be empty). */
  rootGaps: string[]
  confidence: number
  questions: number
  mastery: Record<string, number>
  /** Simulation only: the student's true root gaps, to show whether the diagnosis was right. */
  trueRootGaps: string[]
}

export interface ClassSummary {
  /** True for the simulated sample class, false for students' real codes. */
  simulated: boolean
  students: StudentResult[]
  /** Root cause → students whose top root cause it is, most common first. */
  causes: { id: string; count: number; blocks: number }[]
  /** Share of the class that knows each concept (mean posterior mastery). */
  mastery: Record<string, number>
  noGap: number
  agreement: number
  /** What a wrong-answer count would flag: the concept with the most wrong answers across the class. */
  mostMissed: string
}

/** The sample class is a typical second-month cohort: most foundations are in place. */
const CLASS_PARAMS = { ...DEFAULT_PARAMS, pRoot: 0.93, pGivenPrereqs: 0.9 }

const NAMES = [
  'Aina', 'Bruno', 'Chloé', 'Dani', 'Elif', 'Farid', 'Greta', 'Hugo', 'Inés', 'Jonas', 'Kenji', 'Lucía',
  'Marta', 'Nico', 'Olga', 'Pau', 'Quim', 'Rosa', 'Sven', 'Tariq', 'Uma', 'Vera', 'Wen', 'Xavi',
  'Yara', 'Zoe', 'Arnau', 'Bea',
]

export function simulateClass(
  course: Course,
  opts: { size?: number; seed?: number; weak?: string; weakShare?: number } = {},
): ClassSummary {
  const { size = 28, seed = 7, weak, weakShare = 0.4 } = opts
  const rng = mulberry32(seed)
  const weakDown = weak ? new Set([weak, ...descendants(course, weak)]) : new Set<string>()

  const students: StudentResult[] = []
  const wrong = new Map<string, number>()
  const qById = new Map(course.questions.map((q) => [q.id, q]))
  for (let i = 0; i < size; i++) {
    const s = sampleStudent(course, CLASS_PARAMS, rng)
    if (weak && rng() < weakShare && course.concepts.find((c) => c.id === weak)!.prereqs.every((p) => s.mastered.has(p))) {
      // The lecture on `weak` did not land for this student: they miss it and everything built on it.
      weakDown.forEach((c) => s.mastered.delete(c))
    }
    const trueRootGaps = course.concepts
      .filter((c) => !s.mastered.has(c.id) && c.prereqs.every((p) => s.mastered.has(p)))
      .map((c) => c.id)
    const resp = answers(course, { mastered: s.mastered, rootGaps: new Set(trueRootGaps) }, DEFAULT_PARAMS, rng)

    const m = new DiagnosticModel(course)
    const asked = new Set<string>()
    while (!stopReason(m, asked)) {
      const id = m.nextQuestion(asked)!.id
      asked.add(id)
      m.observe(id, resp.get(id)!)
    }
    for (const o of m.observations)
      if (!o.correct) for (const c of qById.get(o.questionId)!.concepts) wrong.set(c, (wrong.get(c) ?? 0) + 1)
    const d = diagnose(m)
    students.push({
      name: NAMES[i % NAMES.length],
      rootGaps: d.rootGaps,
      confidence: d.rootGaps.length ? d.rootGapProbability[d.rootGaps[0]] : 0,
      questions: asked.size,
      mastery: d.mastery,
      trueRootGaps,
    })
  }

  return { simulated: true, ...summarize(course, students, wrong) }
}

/** Real class: each student's answers replayed through the same model, then aggregated the same way. */
export function classFromResults(
  course: Course,
  results: { name: string; answers: { questionId: string; correct: boolean }[] }[],
): ClassSummary {
  const qById = new Map(course.questions.map((q) => [q.id, q]))
  const wrong = new Map<string, number>()
  const students: StudentResult[] = results.map((r) => {
    const m = new DiagnosticModel(course)
    for (const a of r.answers) {
      m.observe(a.questionId, a.correct)
      if (!a.correct) for (const c of qById.get(a.questionId)!.concepts) wrong.set(c, (wrong.get(c) ?? 0) + 1)
    }
    const d = diagnose(m)
    return {
      name: r.name,
      rootGaps: d.rootGaps,
      confidence: d.rootGaps.length ? d.rootGapProbability[d.rootGaps[0]] : 0,
      questions: r.answers.length,
      mastery: d.mastery,
      trueRootGaps: [],
    }
  })
  return { simulated: false, ...summarize(course, students, wrong) }
}

/** Aggregation shared by the sample and the real class. */
function summarize(
  course: Course,
  students: StudentResult[],
  wrong: Map<string, number>,
): Omit<ClassSummary, 'simulated'> {
  const counts = new Map<string, number>()
  for (const s of students) if (s.rootGaps[0]) counts.set(s.rootGaps[0], (counts.get(s.rootGaps[0]) ?? 0) + 1)
  const causes = [...counts]
    .map(([id, count]) => ({ id, count, blocks: descendants(course, id).size }))
    .sort((a, b) => b.count - a.count || b.blocks - a.blocks)

  const mastery = Object.fromEntries(
    course.concepts.map((c) => [c.id, students.reduce((a, s) => a + s.mastery[c.id], 0) / students.length]),
  )
  const withGap = students.filter((s) => s.trueRootGaps.length > 0 && s.rootGaps[0])
  const agreement = withGap.filter((s) => s.trueRootGaps.includes(s.rootGaps[0])).length / Math.max(1, withGap.length)

  return {
    students,
    causes,
    mastery,
    noGap: students.filter((s) => !s.rootGaps[0]).length,
    agreement,
    mostMissed: [...wrong].reduce((a, b) => (b[1] > a[1] ? b : a), ['', -1] as [string, number])[0],
  }
}
