import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { DiagnosticModel } from '../engine/model'
import { stopReason } from '../engine/diagnosis'
import type { Course } from '../engine/types'
import { classInfo, normalizeCode, readJoin, saveJoin } from '../lib/classApi'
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
  /** From an invite link (#join=CODE): prefill the class code and focus the name field. */
  joinCode?: string
  /** The student joined a class: start the diagnostic for that subject. */
  onJoin: (courseId: string) => void
  /** Back to the normal landing page. */
  onHome: () => void
  /** Clears the student's class join for the whole app. */
  onLeaveClass: () => void
}

export function Landing({ course, courses, onStart, onDemo, last, joinCode, onJoin, onHome, onLeaveClass }: Props) {
  const ex = useMemo(() => exampleDiagnosis(course), [course])
  const acc = evaluation.scenarios.matched.accuracy
  const at10 = { ours: acc['bayes-adaptive'][9], base: acc['most-missed'][9] }
  const [activeJoin, setActiveJoin] = useState(readJoin)
  const [codeText, setCodeText] = useState(joinCode ?? '')
  const [studentName, setStudentName] = useState('')
  const [joinError, setJoinError] = useState('')
  const [joining, setJoining] = useState(false)
  const [found, setFound] = useState<{ name: string; course: string } | null>(null)
  const [finding, setFinding] = useState(Boolean(joinCode))
  const [findError, setFindError] = useState('')

  useEffect(() => {
    if (!joinCode) return
    let live = true
    classInfo(joinCode).then(
      (info) => {
        if (!live) return
        if (courses.some((c) => c.id === info.course)) setFound(info)
        else setFindError("This class uses a subject this page doesn't have.")
        setFinding(false)
      },
      (err: unknown) => {
        if (!live) return
        setFindError(err instanceof Error ? err.message : 'Could not find that class. Check the code.')
        setFinding(false)
      },
    )
    return () => {
      live = false
    }
  }, [joinCode, courses])

  async function join(e: FormEvent) {
    e.preventDefault()
    const code = normalizeCode(codeText)
    const name = studentName.trim()
    if (!code) {
      setJoinError('Enter the class code from your teacher.')
      return
    }
    if (!name) {
      setJoinError('Enter your name.')
      return
    }
    setJoining(true)
    setJoinError('')
    try {
      const info = await classInfo(code)
      if (!courses.some((c) => c.id === info.course)) throw new Error("This class uses a subject this page doesn't have.")
      saveJoin({ code, name, className: info.name, course: info.course })
      onJoin(info.course)
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setJoining(false)
    }
  }

  function startTest(e: FormEvent) {
    e.preventDefault()
    const name = studentName.trim()
    if (!found || !joinCode) return
    if (!name) {
      setJoinError('Enter your name.')
      return
    }
    saveJoin({ code: normalizeCode(joinCode), name, className: found.name, course: found.course })
    onJoin(found.course)
  }

  const joinForm = (
    <form className="join-form" onSubmit={join} aria-labelledby="join-h">
      <p id="join-h" className="hero-start-label">
        Got a class code from your teacher?
      </p>
      <div className="share-row">
        <div className="share-field">
          <label htmlFor="join-code">Class code</label>
          <input
            id="join-code"
            autoComplete="off"
            placeholder="e.g. ABC-DEF"
            value={codeText}
            onChange={(e) => setCodeText(e.target.value)}
          />
        </div>
        <div className="share-field">
          <label htmlFor="join-name">Your name</label>
          <input
            id="join-name"
            maxLength={40}
            placeholder="e.g. Ana"
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
          />
        </div>
        <button className="btn btn-quiet" type="submit" disabled={joining}>
          Join class
        </button>
      </div>
      {joinError && (
        <p role="alert" className="notes-error">
          {joinError}
        </p>
      )}
    </form>
  )

  // An invite link: the student lands on the join panel, not the marketing page.
  if (joinCode) {
    const subject = found ? (courses.find((c) => c.id === found.course)?.title ?? found.course) : ''
    return (
      <div className="landing">
        <section className="join-panel">
          {finding && (
            <p role="status" className="join-status">
              Finding your class…
            </p>
          )}
          {found && (
            <>
              <h1 className="display">Join {found.name}</h1>
              <p className="lede">{subject} · Your teacher sees your result after the test.</p>
              <form className="join-form join-panel-form" onSubmit={startTest}>
                <div className="share-row">
                  <div className="share-field">
                    <label htmlFor="join-name">Your name</label>
                    <input
                      id="join-name"
                      autoFocus
                      maxLength={40}
                      placeholder="e.g. Ana"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                    />
                  </div>
                  <button className="btn btn-primary" type="submit">
                    Start the test
                  </button>
                </div>
                {joinError && (
                  <p role="alert" className="notes-error">
                    {joinError}
                  </p>
                )}
              </form>
            </>
          )}
          {findError && (
            <>
              <p role="alert" className="notes-error">
                {findError}
              </p>
              {joinForm}
            </>
          )}
          <button className="btn-text" onClick={onHome}>
            Not a student? Go to the home page
          </button>
        </section>
      </div>
    )
  }

  function leaveClass() {
    onLeaveClass()
    setActiveJoin(null)
  }

  return (
    <div className="landing">
      {activeJoin && (
        <div className="demo-banner join-active" role="status">
          <span>
            You're in class <strong>{activeJoin.className}</strong> as {activeJoin.name}.
          </span>
          <span className="join-active-actions">
            <button className="btn btn-primary btn-sm" onClick={() => onJoin(activeJoin.course)}>
              Start the test
            </button>
            <button className="btn-text" onClick={leaveClass}>
              Leave class
            </button>
          </span>
        </div>
      )}
      <section className="hero">
        <div className="hero-copy">
          <h1 className="display">
            Find the one topic behind your wrong answers. <em>Ten questions, five minutes.</em>
          </h1>
          <p className="lede">
            RootCause asks you about ten questions, picking each one to tell it the most about you at that moment. It
            then looks at which topics depend on which, finds the topic you have not learned, and tells you what to
            study first.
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
            <p className="subject-hint">At school? Choose Algebra foundations. At university? Choose Linear Algebra.</p>
            {joinForm}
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
            RootCause circles the cause, and shades the topics it holds back.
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
              <p>Paste your notes. Google's AI builds the map and questions, then RootCause runs the diagnosis.</p>
            </div>
            <a className="btn btn-quiet" href="#notes">
              Use my notes
            </a>
          </li>
          <li>
            <div>
              <h3>Teaching a class?</h3>
              <p>See which topic to re-teach: every student's root cause on one page.</p>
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
              Each question is picked to tell RootCause the most about what you know, so you never sit through thirty
              questions on things you clearly understand.
            </p>
          </li>
          <li>
            <h3>Infer</h3>
            <p>
              A wrong answer on eigenvalues is also a hint about determinants. After every answer, RootCause re-scores
              every topic, using the map of which topics need which.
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
