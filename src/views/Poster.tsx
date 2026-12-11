import { useMemo } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { DiagnosticModel } from '../engine/model'
import { stopReason } from '../engine/diagnosis'
import type { Course } from '../engine/types'
import evaluation from '../data/evaluation.json'
import './Poster.css'

/** 1500×1000 (3:2) cover image for the Devpost gallery. Route: #poster (not linked). */
export function Poster({ course }: { course: Course }) {
  const ex = useMemo(() => {
    const missing = new Set(['det', 'inverse', 'eigen', 'diag'])
    const m = new DiagnosticModel(course)
    const asked = new Set<string>()
    while (!stopReason(m, asked)) {
      const q = course.questions.find((x) => x.id === m.nextQuestion(asked)!.id)!
      asked.add(q.id)
      m.observe(q.id, !q.concepts.some((c) => missing.has(c)))
    }
    return { mastery: m.mastery(), root: m.rootGapProbability() }
  }, [course])
  const acc = evaluation.scenarios.matched.accuracy
  const pct = (x: number) => `${Math.round(x * 100)}%`

  return (
    <div className="poster">
      <div className="poster-copy">
        <p className="poster-mark">
          <svg width="34" height="34" viewBox="0 0 22 22" aria-hidden="true">
            <circle cx="11" cy="6" r="4" fill="var(--pen)" />
            <path
              d="M11 10 V19 M11 13 C 8 14, 5 15, 4 19 M11 13 C 14 14, 17 15, 18 19"
              stroke="var(--ink)"
              strokeWidth="1.6"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
          RootCause
        </p>
        <h1>
          You keep missing eigenvalue questions. <em>The problem might be determinants.</em>
        </h1>
        <p className="poster-sub">
          An adaptive quiz + exact Bayesian inference over the prerequisite map finds the concept behind your
          mistakes.
        </p>
        <p className="poster-stat">
          <span className="mono">{pct(acc['bayes-adaptive'][9])}</span> root cause found after 10 questions
          <span className="poster-vs">
            vs <span className="mono">{pct(acc['most-missed'][9])}</span> for "most-missed topic"
          </span>
        </p>
      </div>
      <div className="poster-graph">
        <ConceptGraph course={course} mastery={ex.mastery} rootGapProbability={ex.root} />
      </div>
    </div>
  )
}
