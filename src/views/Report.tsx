import { useMemo } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { MathText } from '../components/MathText'
import { diagnose } from '../engine/diagnosis'
import type { DiagnosticModel } from '../engine/model'
import type { Answer } from './Quiz'

const pct = (x: number) => `${Math.round(x * 100)}%`
const LETTERS = ['A', 'B', 'C', 'D', 'E']

function list(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function short(names: string[]): string {
  if (names.length <= 3) return list(names)
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} other concepts`
}

interface Props {
  model: DiagnosticModel
  history: Answer[]
  onRestart: () => void
}

export function Report({ model, history, onRestart }: Props) {
  const { course } = model
  const d = useMemo(() => diagnose(model), [model])
  const byId = new Map(course.concepts.map((c) => [c.id, c]))
  const name = (id: string) => byId.get(id)!.name
  const qById = new Map(course.questions.map((q) => [q.id, q]))
  const wrong = history.filter((h) => !h.correct).length

  const root = d.rootGaps
  const allGood = root.length === 0 && d.blocked.length === 0

  return (
    <div className="report">
      <section className="report-head">
        <p className="report-kicker">
          Your diagnosis · {history.length} answers, {wrong} wrong
        </p>
        {allGood ? (
          <h1 className="display">No gaps found. You look solid across all {course.concepts.length} concepts.</h1>
        ) : root.length > 0 ? (
          <h1 className="display">
            {root.length === 1 ? 'Your root cause is ' : 'Your root causes are '}
            <em>{list(root.map(name))}</em>.
          </h1>
        ) : (
          <h1 className="display">Some gaps, but no single clear cause yet.</h1>
        )}

        {root.map((id) => {
          const e = d.evidence[id]
          return (
            <p key={id} className="report-evidence">
              <span className="prob mono">{pct(d.rootGapProbability[id])}</span>{' '}
              <span>
                probability that <strong>{name(id)}</strong> is a root gap.{' '}
                {e.directAsked > 0 &&
                  `You missed ${e.directWrong} of ${e.directAsked} question${e.directAsked > 1 ? 's' : ''} on it directly. `}
                {e.downstreamWrong > 0 &&
                  `${e.downstreamWrong} more wrong answer${e.downstreamWrong > 1 ? 's' : ''} on ${short(
                    e.downstreamConcepts.map(name),
                  )} ${e.downstreamWrong > 1 ? 'trace' : 'traces'} back to it, because ${
                    e.downstreamConcepts.length > 1 ? 'those concepts build' : 'that concept builds'
                  } on ${name(id)}.`}
              </span>
            </p>
          )
        })}
        {!allGood && root.length === 0 && (
          <p className="report-evidence">
            The answers point to weak spots but don't separate cause from symptom. Answer a few more questions for a
            sharper picture.
          </p>
        )}
      </section>

      <section className="report-graph" aria-label="Your prerequisite map">
        <ConceptGraph
          course={course}
          mastery={d.mastery}
          rootGapProbability={d.rootGapProbability}
          caption="Foundations at the bottom. Percentages are the estimated probability that you know each concept."
        />
      </section>

      {d.path.length > 0 && (
        <section className="path" aria-labelledby="path-h">
          <h2 id="path-h" className="section-title">
            Study in this order
          </h2>
          <p className="section-lede">
            Fix the cause first; the {d.path.length > 1 ? 'concepts after it' : 'rest'} often get easier on their own.
          </p>
          <ol className="path-list">
            {d.path.map((id) => {
              const c = byId.get(id)!
              const isRoot = root.includes(id)
              const missingPrereqs = c.prereqs.filter((p) => d.mastery[p] < 0.5)
              return (
                <li key={id} className={isRoot ? 'is-root' : ''}>
                  <div className="path-head">
                    <h3>{c.name}</h3>
                    <span className={`chip ${isRoot ? 'chip-pen' : 'chip-blocked'}`}>
                      {isRoot
                        ? 'Root cause'
                        : missingPrereqs.length
                          ? `Waits on ${list(missingPrereqs.map(name))}`
                          : 'Gap'}
                    </span>
                  </div>
                  <p className="path-summary">
                    <MathText text={c.summary} />
                  </p>
                  <p className="path-example">
                    <span className="path-example-label">Example</span>
                    <MathText text={c.example} />
                  </p>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      <section className="review" aria-labelledby="review-h">
        <details>
          <summary>
            <h2 id="review-h" className="section-title">
              Your answers
            </h2>
            <span className="review-count">{history.length} questions</span>
          </summary>
          <ol className="review-list">
            {history.map((h) => {
              const q = qById.get(h.questionId)!
              return (
                <li key={h.questionId} className={h.correct ? 'is-correct' : 'is-wrong'}>
                  <span className="review-mark" aria-label={h.correct ? 'Correct' : 'Wrong'}>
                    {h.correct ? '✓' : '✕'}
                  </span>
                  <div>
                    <p className="review-q">
                      <MathText text={q.prompt} />
                    </p>
                    <p className="review-a">
                      {h.chosen === null ? "You said you didn't know." : <>You chose {LETTERS[h.chosen]}. </>}
                      {!h.correct && (
                        <>
                          {' '}
                          Correct: <MathText text={q.options[q.answer]} />
                        </>
                      )}
                    </p>
                    <p className="review-concepts">{q.concepts.map(name).join(', ')}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        </details>
      </section>

      <div className="report-actions">
        <button className="btn btn-primary" onClick={onRestart}>
          Retake the diagnostic
        </button>
        <button className="btn btn-quiet" onClick={() => print()}>
          Save as PDF
        </button>
        <a className="btn btn-quiet" href="#how">
          How the diagnosis works
        </a>
      </div>
    </div>
  )
}
