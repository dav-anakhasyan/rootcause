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
  /** Probability that each concept is a root cause for this student. */
  rootGapProbability: Record<string, number>
  /** Study order from the diagnosis. */
  path: string[]
  confidence: number
  questions: number
  mastery: Record<string, number>
  /** Simulation only: the student's true root gaps, to show whether the diagnosis was right. */
  trueRootGaps: string[]
  /** When the student took the test (real classes with a dated code only). */
  takenAt?: Date
  /** Every answer, in the order asked. */
  answers: { questionId: string; correct: boolean }[]
}

export interface ClassSummary {
  /** True for the simulated sample class, false for students' real codes. */
  simulated: boolean
  students: StudentResult[]
  /**
   * Root cause → students who have it as any of their gaps (`count`), as their top gap (`primary`),
   * and their names, most likely first. A student with two gaps appears in two rows.
   */
  causes: { id: string; count: number; primary: number; blocks: number; students: string[] }[]
  /** 'whole-class': one gap dominates. 'groups': teach by group. 'none': no gap in common. */
  focus: 'whole-class' | 'groups' | 'none'
  /** Share of the class that knows each concept (mean posterior mastery). */
  mastery: Record<string, number>
  noGap: number
  noGapStudents: string[]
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
      rootGapProbability: d.rootGapProbability,
      path: d.path,
      confidence: d.rootGaps.length ? d.rootGapProbability[d.rootGaps[0]] : 0,
      questions: asked.size,
      mastery: d.mastery,
      trueRootGaps,
      answers: m.observations.map((o) => ({ questionId: o.questionId, correct: o.correct })),
    })
  }

  return { simulated: true, ...summarize(course, students, wrong) }
}

/** Real class: each student's answers replayed through the same model, then aggregated the same way. */
export function classFromResults(
  course: Course,
  results: { name: string; answers: { questionId: string; correct: boolean }[]; takenAt?: Date }[],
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
      rootGapProbability: d.rootGapProbability,
      path: d.path,
      confidence: d.rootGaps.length ? d.rootGapProbability[d.rootGaps[0]] : 0,
      questions: r.answers.length,
      mastery: d.mastery,
      trueRootGaps: [],
      takenAt: r.takenAt,
      answers: r.answers,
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
  const ids = new Set(students.flatMap((s) => s.rootGaps))
  const causes = [...ids]
    .map((id) => {
      const holders = students
        .filter((s) => s.rootGaps.includes(id))
        .sort((a, b) => b.rootGapProbability[id] - a.rootGapProbability[id])
      return {
        id,
        count: holders.length,
        primary: students.filter((s) => s.rootGaps[0] === id).length,
        blocks: descendants(course, id).size,
        students: holders.map((s) => s.name),
      }
    })
    .sort((a, b) => b.count - a.count || b.primary - a.primary || b.blocks - a.blocks)
  const n = students.length
  const focus: ClassSummary['focus'] =
    causes.length === 0
      ? 'none'
      : n === 1 || causes[0].count >= Math.max(2, Math.ceil(0.25 * n))
        ? 'whole-class'
        : 'groups'
  const noGapStudents = students.filter((s) => s.rootGaps.length === 0).map((s) => s.name)

  const mastery = Object.fromEntries(
    course.concepts.map((c) => [c.id, students.reduce((a, s) => a + s.mastery[c.id], 0) / students.length]),
  )
  const withGap = students.filter((s) => s.trueRootGaps.length > 0 && s.rootGaps[0])
  const agreement = withGap.filter((s) => s.trueRootGaps.includes(s.rootGaps[0])).length / Math.max(1, withGap.length)

  return {
    students,
    causes,
    focus,
    mastery,
    noGap: noGapStudents.length,
    noGapStudents,
    agreement,
    mostMissed: [...wrong].reduce((a, b) => (b[1] > a[1] ? b : a), ['', -1] as [string, number])[0],
  }
}
