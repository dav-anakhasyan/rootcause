import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { MathText } from '../components/MathText'
import { DEFAULT_POLICY, stopReason } from '../engine/diagnosis'
import { DiagnosticModel } from '../engine/model'
import type { Course } from '../engine/types'

export interface Answer {
  questionId: string
  /** null = "I don't know" */
  chosen: number | null
  correct: boolean
}

const LETTERS = ['A', 'B', 'C', 'D', 'E']

interface Props {
  course: Course
  onFinish: (model: DiagnosticModel, history: Answer[]) => void
  /** Autoplay a simulated student who has not mastered these concepts. */
  demo?: { missing: string[] }
}

export function Quiz({ course, onFinish, demo }: Props) {
  const [autoplay, setAutoplay] = useState(!!demo)
  const model = useMemo(() => new DiagnosticModel(course), [course])
  const H0 = useMemo(() => model.entropy(), [model])
  const [asked, setAsked] = useState<Set<string>>(() => new Set())
  const [current, setCurrent] = useState(() => model.nextQuestion(new Set())!)
  const [history, setHistory] = useState<Answer[]>([])
  const [answered, setAnswered] = useState<Answer | null>(null)
  const [beliefs, setBeliefs] = useState(() => ({
    mastery: model.mastery(),
    root: model.rootGapProbability(),
    entropy: H0,
  }))
  const nextRef = useRef<HTMLButtonElement>(null)

  const q = course.questions.find((x) => x.id === current.id)!
  const conceptNames = q.concepts.map((id) => course.concepts.find((c) => c.id === id)!.name)
  const done = answered ? stopReason(model, asked, DEFAULT_POLICY) : null

  const answer = useCallback(
    (chosen: number | null) => {
      if (answered) return
      const correct = chosen === q.answer
      model.observe(q.id, correct)
      const a: Answer = { questionId: q.id, chosen, correct }
      setAnswered(a)
      setHistory((h) => [...h, a])
      setAsked((s) => new Set(s).add(q.id))
      setBeliefs({ mastery: model.mastery(), root: model.rootGapProbability(), entropy: model.entropy() })
    },
    [answered, model, q],
  )

  const next = useCallback(() => {
    if (!answered) return
    if (done) return onFinish(model, history)
    setCurrent(model.nextQuestion(asked)!)
    setAnswered(null)
  }, [answered, asked, done, history, model, onFinish])

  useEffect(() => {
    if (answered && !autoplay) nextRef.current?.focus()
  }, [answered, autoplay])

  // Demo mode: a simulated student answers on their own.
  useEffect(() => {
    if (!autoplay || !demo) return
    const t = setTimeout(
      () => {
        if (answered) return next()
        const knows = !q.concepts.some((c) => demo.missing.includes(c))
        answer(knows ? q.answer : (q.answer + 1) % q.options.length)
      },
      answered ? 1500 : 1000,
    )
    return () => clearTimeout(t)
  }, [autoplay, demo, answered, answer, next, q])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (!answered) {
        const k = e.key.toUpperCase()
        const i = LETTERS.indexOf(k) >= 0 ? LETTERS.indexOf(k) : Number(k) - 1
        if (i >= 0 && i < q.options.length) answer(i)
        if (k === '?') answer(null)
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [answered, answer, q.options.length])

  const certainty = Math.max(0, Math.min(1, 1 - beliefs.entropy / H0))
  const n = history.length + (answered ? 0 : 1)

  return (
    <div className="quiz">
      <section className="quiz-main" aria-labelledby="q-prompt">
        {demo && (
          <div className="demo-banner" role="note">
            <p>
              {autoplay ? 'Demo running: ' : 'Demo paused: '}a simulated student who never learned{' '}
              <strong>{demo.missing.map((id) => course.concepts.find((c) => c.id === id)!.name)[0]}</strong> is
              answering.
            </p>
            {autoplay && (
              <button className="btn-text" onClick={() => setAutoplay(false)}>
                Pause and answer yourself
              </button>
            )}
          </div>
        )}
        <div className="quiz-status">
          <span className="quiz-count">
            Question <span className="mono">{n}</span>
            <span className="quiz-count-max"> of at most {DEFAULT_POLICY.maxQuestions}</span>
          </span>
          <span className="certainty" title="How much of the initial uncertainty has been resolved">
            <span className="certainty-label">Diagnosis certainty</span>
            <span className="certainty-bar" role="progressbar" aria-valuenow={Math.round(certainty * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Diagnosis certainty">
              <span className="certainty-fill" style={{ transform: `scaleX(${certainty.toFixed(3)})` }} />
            </span>
            <span className="mono certainty-pct">{Math.round(certainty * 100)}%</span>
          </span>
        </div>

        <p className="quiz-why">
          Tests <strong>{conceptNames.join(' + ')}</strong>. Chosen because it is the most informative question right
          now (<span className="mono">{current.gain.toFixed(2)}</span> bits).
        </p>

        <h1 id="q-prompt" className="quiz-prompt" key={q.id}>
          <MathText text={q.prompt} />
        </h1>

        <ol className="options" aria-label="Answer options" key={`${q.id}-options`}>
          {q.options.map((opt, i) => {
            let state = ''
            if (answered) {
              if (i === q.answer) state = 'is-correct'
              else if (i === answered.chosen) state = 'is-wrong'
              else state = 'is-dim'
            }
            return (
              <li key={i}>
                <button
                  className={`option ${state}`}
                  onClick={() => answer(i)}
                  disabled={!!answered}
                  aria-label={`Option ${LETTERS[i]}`}
                >
                  <span className="option-key mono">{LETTERS[i]}</span>
                  <MathText className="option-text" text={opt} />
                  {answered && i === q.answer && <span className="option-tag">Correct answer</span>}
                  {answered && i === answered.chosen && i !== q.answer && <span className="option-tag">Your answer</span>}
                </button>
              </li>
            )
          })}
        </ol>

        {!answered && (
          <div className="quiz-aux">
            <button className="btn-text" onClick={() => answer(null)}>
              I don't know
            </button>
            <span className="quiz-hint">
              Guessing makes the diagnosis worse. Press <span className="kbd">A</span>–<span className="kbd">D</span> to
              answer, <span className="kbd">?</span> if you don't know.
            </span>
          </div>
        )}

        {answered && (
          <div className={`feedback ${answered.correct ? 'is-correct' : 'is-wrong'}`} role="status">
            <p className="feedback-head">
              {answered.correct
                ? 'Correct.'
                : answered.chosen === null
                  ? `Noted. The answer is ${LETTERS[q.answer]}.`
                  : `Not quite. The answer is ${LETTERS[q.answer]}.`}
            </p>
            <p className="feedback-body">
              <MathText text={q.explanation} />
            </p>
            <div className="feedback-actions">
              <button ref={nextRef} className="btn btn-primary" onClick={next}>
                {done ? 'See my diagnosis' : 'Next question'} <span className="kbd">Enter</span>
              </button>
              {!done && history.length >= 3 && (
                <button className="btn-text" onClick={() => onFinish(model, history)}>
                  Finish early
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <aside className="quiz-side" aria-label="Live estimate of what you know">
        <ConceptGraph
          course={course}
          mastery={beliefs.mastery}
          rootGapProbability={beliefs.root}
          focus={q.concepts}
          showVerdicts={history.length >= 2}
          caption="Live estimate, updated after every answer. Foundations at the bottom; the outlined box is being tested."
        />
      </aside>
    </div>
  )
}
