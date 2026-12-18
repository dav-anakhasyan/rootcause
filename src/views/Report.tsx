import { useMemo, useState } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { MathText } from '../components/MathText'
import { diagnose } from '../engine/diagnosis'
import type { DiagnosticModel } from '../engine/model'
import { encodeStudentCode } from '../engine/studentCode'
import type { Answer } from './Quiz'

const pct = (x: number) => `${Math.round(x * 100)}%`
const LETTERS = ['A', 'B', 'C', 'D', 'E']

function list(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function short(names: string[]): string {
  if (names.length <= 3) return list(names)
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} other topics`
}

/** The automatic send of a result to a joined class. */
export interface SubmitState {
  status: 'sending' | 'ok' | 'error'
  className: string
  studentCode: string
  error?: string
}

function SubmitLine({ submission, onRetry }: { submission: SubmitState; onRetry?: () => void }) {
  if (submission.status === 'error') {
    return (
      <div className="share-sent">
        <p role="alert" className="notes-error">
          {submission.error}
        </p>
        <button className="btn btn-quiet btn-sm" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  }
  return (
    <p role="status" className="share-status">
      {submission.status === 'ok'
        ? `Sent to ${submission.className}. Your teacher can see it now.`
        : `Sending your result to ${submission.className}…`}
    </p>
  )
}

interface Props {
  model: DiagnosticModel
  history: Answer[]
  /** The automatic send to a joined class, if this diagnostic was taken in one. */
  submission?: SubmitState | null
  onRetrySubmit?: () => void
  onRestart: () => void
  /** Start a re-check quiz on one root gap; `before` is how sure we were it was a gap. */
  onRecheck: (concept: string, before: number) => void
  demo?: boolean
  recheck?: { concept: string; before: number }
  /** Show the "send your result to your teacher" code (not for the demo or sample courses). */
  teacherCode?: boolean
}

export function Report({ model, history, onRestart, onRecheck, demo, recheck, teacherCode, submission, onRetrySubmit }: Props) {
  const { course } = model
  const d = useMemo(() => diagnose(model), [model])
  const [studentName, setStudentName] = useState('')
  const [code, setCode] = useState('')
  const [status, setStatus] = useState('')
  const byId = new Map(course.concepts.map((c) => [c.id, c]))
  // A topic id that is not in this course is shown as the id, never a crash.
  const name = (id: string) => byId.get(id)?.name ?? id
  const qById = new Map(course.questions.map((q) => [q.id, q]))
  const wrong = history.filter((h) => !h.correct).length

  const root = d.rootGaps
  const allGood = root.length === 0 && d.blocked.length === 0
  const hasDownstream = root.some((id) => d.evidence[id].downstreamWrong > 0)
  const canRecheck = (id: string) => course.questions.some((q) => q.concepts.includes(id))
  const canCheck = root.length > 0 && canRecheck(root[0])
  const described = new Set<string>()

  const manual = (
    <>
      <p className="section-lede">
        Your teacher pastes this code on the For teachers page and sees the whole class. Nothing is uploaded.
      </p>
      <div className="share-row">
        <div className="share-field">
          <label htmlFor="share-name">Your name</label>
          <input
            id="share-name"
            maxLength={40}
            placeholder="e.g. Ana"
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
          />
        </div>
        <button
          className="btn btn-quiet"
          disabled={!studentName.trim()}
          onClick={async () => {
            const text = encodeStudentCode(
              course,
              studentName,
              history.map((h) => ({ questionId: h.questionId, correct: h.correct })),
            )
            setCode(text)
            try {
              await navigator.clipboard.writeText(text)
              setStatus('Copied. Send it to your teacher.')
            } catch {
              setStatus('Copy it by hand:')
            }
          }}
        >
          Copy code for my teacher
        </button>
        {!studentName.trim() && <p className="section-lede">Type your name above first, then copy the code.</p>}
      </div>
      {code && (
        <input
          className="share-code"
          readOnly
          aria-label="Your code"
          value={code}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      {status && (
        <p role="status" className="share-status">
          {status}
        </p>
      )}
    </>
  )

  return (
    <div className="report">
      {demo &&
        (byId.has('det') ? (
          <p className="report-demo">
            <strong>Demo.</strong> This is the report for a simulated student who never learned{' '}
            {name('det')}. The questions were answered for them automatically. Start the diagnostic to get your own.
          </p>
        ) : (
          <p className="report-demo">
            <strong>Demo.</strong> This is the report for a simulated student. The questions were answered for them
            automatically. Start the diagnostic to get your own.
          </p>
        ))}
      <section className="report-head">
        {recheck && (
          <p className="report-recheck">
            Re-check of {name(recheck.concept)}: {pct(recheck.before)} sure it was a gap before,{' '}
            {pct(d.rootGapProbability[recheck.concept])} now.{' '}
            {d.rootGapProbability[recheck.concept] < 0.3
              ? 'Looks fixed. Move to the next step of your plan.'
              : 'Still a gap. Go through the summary and example again, then re-check.'}
          </p>
        )}
        <p className="report-kicker">
          Your diagnosis · {history.length} questions, {wrong} wrong
        </p>
        {submission && (
          <p className={`report-submit${submission.status === 'error' ? ' report-submit-error' : ''}`}>
            {submission.status === 'ok' && `✓ Sent to ${submission.className}`}
            {submission.status === 'sending' && `Sending to ${submission.className}…`}
            {submission.status === 'error' && (
              <>
                Not sent to {submission.className}.{' '}
                <button className="btn-text" onClick={onRetrySubmit}>
                  Try again
                </button>
              </>
            )}
          </p>
        )}
        {allGood ? (
          <h1 className="display">No gaps found. You look solid across all {course.concepts.length} topics.</h1>
        ) : root.length > 0 ? (
          <h1 className="display">
            {root.length === 1 ? (
              <>
                Your mistakes come from one gap: <em>{name(root[0])}</em>.
              </>
            ) : (
              <>
                Your mistakes come from {root.length} gaps: <em>{list(root.map(name))}</em>.
              </>
            )}
          </h1>
        ) : (
          <h1 className="display">Some gaps, but no single clear cause yet.</h1>
        )}

        {root.length > 0 && (
          <p className="report-lede">
            {hasDownstream ? (
              <>
                Learn {root.length === 1 ? 'this topic' : 'these topics'} first. The other topics you got wrong build on{' '}
                {root.length === 1 ? 'it' : 'them'}, so they should get easier once {root.length === 1 ? 'it is' : 'they are'}{' '}
                fixed.
              </>
            ) : (
              <>
                Learn {root.length === 1 ? 'this topic' : 'these topics'} first: the rest of your map looks solid.
              </>
            )}
          </p>
        )}

        {root.map((id) => {
          const e = d.evidence[id]
          const p = d.rootGapProbability[id]
          const direct =
            e.directAsked > 0 && e.directWrong > 0
              ? `You missed ${e.directWrong} of ${e.directAsked} question${e.directAsked > 1 ? 's' : ''} on ${name(id)} itself. `
              : ''
          // Gaps that share the same downstream topics would repeat the same sentence.
          const key = e.downstreamConcepts.join('|')
          const repeated = e.downstreamWrong > 0 && described.has(key)
          if (e.downstreamWrong > 0) described.add(key)
          const downstream =
            repeated
              ? `The same wrong answers also depend on ${name(id)}.`
              : e.downstreamWrong > 0
              ? `Your ${e.downstreamWrong} wrong answer${e.downstreamWrong > 1 ? 's' : ''} on ${short(
                  e.downstreamConcepts.map(name),
                )} also point here: ${
                  e.downstreamConcepts.length > 1 ? 'those topics need' : 'that topic needs'
                } ${name(id)}, so a gap in ${name(id)} makes ${e.downstreamConcepts.length > 1 ? 'them' : 'it'} hard too.`
              : ''
          return (
            <p key={id} className="report-evidence">
              <span className="prob mono">{pct(p)}</span> <span>sure. {direct}{downstream}</span>
            </p>
          )
        })}
        {root.length > 0 && (
          <p className="report-note">
            "Sure" is how confident RootCause is, based on all your answers, that this is the gap behind your mistakes.
          </p>
        )}
        {!allGood && root.length === 0 && (
          <p className="report-evidence">
            The answers point to weak spots but don't separate cause from symptom. Answer a few more questions for a
            sharper picture.
          </p>
        )}
      </section>

      <section className="report-graph" aria-label="Your map of topics">
        <h2 className="section-title">Your map of topics</h2>
        <ConceptGraph
          course={course}
          mastery={d.mastery}
          rootGapProbability={d.rootGapProbability}
          caption="Each box is a topic. Basics are at the bottom; an arrow points to a topic that builds on it. The % is how likely it is that you already know the topic."
        />
      </section>

      {d.path.length > 0 && (
        <section className="path" aria-labelledby="path-h">
          <h2 id="path-h" className="section-title">
            Study in this order
          </h2>
          <p className="section-lede">
            {d.path.length === 1
              ? 'Start here. This is the one topic to fix.'
              : 'Start at 1. Each step needs the ones before it, so this order is the fastest way to fix your mistakes.'}
          </p>
          <ol className="path-list">
            {d.path.filter((id) => byId.has(id)).map((id) => {
              const c = byId.get(id)!
              const isRoot = root.includes(id)
              const missingPrereqs = c.prereqs.filter((p) => d.mastery[p] < 0.5)
              return (
                <li key={id} className={isRoot ? 'is-root' : ''}>
                  <div className="path-head">
                    <h3>{c.name}</h3>
                    <span className={`chip ${isRoot ? 'chip-pen' : 'chip-blocked'}`}>
                      {isRoot
                        ? 'Start here'
                        : missingPrereqs.length
                          ? `After ${list(missingPrereqs.map(name))}`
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
                  {isRoot && canRecheck(id) && (
                    <button className="btn-text" onClick={() => onRecheck(id, d.rootGapProbability[id])}>
                      I've studied this. Check me again
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {teacherCode && (
        <section className="share" aria-labelledby="share-h">
          <h2 id="share-h" className="section-title">
            Send your result to your teacher
          </h2>
          {submission && <SubmitLine submission={submission} onRetry={onRetrySubmit} />}
          {submission ? (
            <details className="share-more">
              <summary>No class code? Copy a code instead</summary>
              {manual}
            </details>
          ) : (
            manual
          )}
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
            {history.filter((h) => qById.has(h.questionId)).map((h) => {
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
        {canCheck && (
          <button className="btn btn-primary" onClick={() => onRecheck(root[0], d.rootGapProbability[root[0]])}>
            Check me again on {name(root[0])}
          </button>
        )}
        <button className={`btn ${canCheck ? 'btn-quiet' : 'btn-primary'}`} onClick={onRestart}>
          Retake the diagnostic
        </button>
        <button className="btn btn-quiet" onClick={() => print()} title="Opens the print window. Choose PDF, then Save as PDF.">
          Print or save as PDF
        </button>
        <a className="btn btn-quiet" href="#how">
          How the diagnosis works
        </a>
      </div>
    </div>
  )
}
