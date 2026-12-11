import { useMemo } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { DiagnosticModel } from '../engine/model'
import { stopReason } from '../engine/diagnosis'
import type { Course } from '../engine/types'
import evaluation from '../data/evaluation.json'

/** A worked example: a student who never really learned determinants. */
function exampleDiagnosis(course: Course) {
  const missing = new Set(['det', 'inverse', 'eigen', 'diag'])
  const m = new DiagnosticModel(course)
  const asked = new Set<string>()
  while (!stopReason(m, asked)) {
    const q = course.questions.find((x) => x.id === m.nextQuestion(asked)!.id)!
    asked.add(q.id)
    m.observe(q.id, !q.concepts.some((c) => missing.has(c)))
  }
  return { mastery: m.mastery(), root: m.rootGapProbability(), asked: asked.size }
}

const pct = (x: number) => `${Math.round(x * 100)}%`

interface Props {
  course: Course
  courses: Course[]
  onStart: (course?: Course) => void
  onDemo: () => void
  /** The last saved diagnosis, if any. */
  last?: { title: string; questions: number }
}

export function Landing({ course, courses, onStart, onDemo, last }: Props) {
  const ex = useMemo(() => exampleDiagnosis(course), [course])
  const acc = evaluation.scenarios.matched.accuracy
  const at10 = { ours: acc['bayes-adaptive'][9], base: acc['most-missed'][9] }

  return (
    <div className="landing">
      <section className="hero">
        <div className="hero-copy">
          <h1 className="display">
            You keep missing eigenvalue questions. <em>The problem might be determinants.</em>
          </h1>
          <p className="lede">
            RootCause asks you about ten questions, each picked to be the most informative one at that moment. It
            then reasons over the prerequisite map of your course to find the concept that is actually broken, and
            tells you what to study first.
          </p>
          <div className="hero-start">
            <p className="hero-start-label">Choose a subject to start</p>
            <div className="subject-pick">
              {courses.map((c) => (
                <button key={c.id} className="subject-chip" onClick={() => onStart(c)}>
                  <span className="subject-chip-name">{c.title}</span>
                  <span className="subject-chip-meta">{c.subtitle}</span>
                </button>
              ))}
              <a className="subject-chip subject-chip-any" href="#notes">
                <span className="subject-chip-name">Any other subject</span>
                <span className="subject-chip-meta">Built from your own notes</span>
              </a>
            </div>
          </div>
          <div className="hero-actions">
            <button className="btn btn-quiet" onClick={onDemo}>
              Watch a demo student
            </button>
            <p className="hero-meta">About 10 questions · 5 minutes · no sign-up. The demo answers on its own in 30 seconds.</p>
          </div>
          {last && (
            <p className="hero-last">
              Your last diagnosis: {last.title} · {last.questions} questions. <a href="#report">Open it</a>
            </p>
          )}
        </div>
        <div className="hero-graph" aria-label="Example diagnosis">
          <p className="hero-graph-note">
            Example from linear algebra: a student who never really learned determinants. After {ex.asked} answers
            RootCause circles the cause, and hatches what it blocks.
          </p>
          <ConceptGraph course={course} mastery={ex.mastery} rootGapProbability={ex.root} />
        </div>
      </section>

      <section className="proof">
        <p>
          On {evaluation.students.toLocaleString('en')} simulated students, RootCause named a true root cause{' '}
          <strong>{pct(at10.ours)}</strong> of the time after 10 questions. Ranking topics by how many questions you
          got wrong, the way most quiz apps report results, managed <strong>{pct(at10.base)}</strong>.{' '}
          <a href="#how">See the experiment</a>
        </p>
      </section>

      <section className="subjects" aria-labelledby="subjects-h">
        <h2 id="subjects-h" className="section-title">
          Pick a subject
        </h2>
        <ul className="subject-list">
          {courses.map((c) => (
            <li key={c.id}>
              <div>
                <h3>{c.title}</h3>
                <p>
                  {c.subtitle} · {c.concepts.slice(0, 4).map((x) => x.name).join(', ')}…
                </p>
              </div>
              <button className="btn btn-quiet" onClick={() => onStart(c)}>
                Start
              </button>
            </li>
          ))}
          <li>
            <div>
              <h3>Anything else</h3>
              <p>Paste your notes; Gemini builds the map and questions, RootCause runs the diagnosis.</p>
            </div>
            <a className="btn btn-quiet" href="#notes">
              Use my notes
            </a>
          </li>
          <li>
            <div>
              <h3>Teaching a class?</h3>
              <p>See which concept to re-teach: every student's root cause on one page.</p>
            </div>
            <a className="btn btn-quiet" href="#class">
              Open the class view
            </a>
          </li>
        </ul>
      </section>

      <section className="steps" aria-labelledby="steps-h">
        <h2 id="steps-h" className="section-title">
          A symptom is not a cause
        </h2>
        <ol className="steps-list">
          <li>
            <h3>Answer</h3>
            <p>
              Each question is chosen to shrink the uncertainty about what you know, so you never sit through thirty
              questions on things you clearly understand.
            </p>
          </li>
          <li>
            <h3>Infer</h3>
            <p>
              A wrong answer on eigenvalues is evidence about determinants too. Exact Bayesian inference over the
              prerequisite graph weighs every answer against every concept.
            </p>
          </li>
          <li>
            <h3>Repair</h3>
            <p>
              You get the root cause with its evidence, and a study path in the order that unblocks the most:
              foundations first.
            </p>
          </li>
        </ol>
      </section>
    </div>
  )
}
