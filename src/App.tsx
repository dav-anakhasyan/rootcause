import { useEffect, useState } from 'react'
import { linearAlgebra } from './courses/linearAlgebra'
import { algebra } from './courses/algebra'
import { DiagnosticModel } from './engine/model'
import type { Course } from './engine/types'
import { Landing } from './views/Landing'
import { Quiz, type Answer } from './views/Quiz'
import { Report, type SubmitState } from './views/Report'
import { HowItWorks } from './views/HowItWorks'
import { Notes } from './views/Notes'
import { Poster } from './views/Poster'
import { ClassView } from './views/ClassView'
import { LogoMark } from './components/LogoMark'
import { encodeStudentCode } from './engine/studentCode'
import { readJoin, saveJoin, submitResult, type JoinInfo } from './lib/classApi'
import type { TeachLink } from './lib/teacherApi'
import { clearProgress, readProgress, writeProgress } from './lib/progress'
import './App.css'

type View =
  | { name: 'landing'; joinCode?: string }
  | { name: 'quiz'; key: number; course: Course; demo?: boolean; fromDemo?: boolean; recheck?: { concept: string; prior: Answer[]; before: number }; initialHistory?: Answer[] }
  | { name: 'report'; model: DiagnosticModel; history: Answer[]; demo?: boolean; recheck?: { concept: string; before: number } }
  | { name: 'how' }
  | { name: 'notes' }
  | { name: 'class'; teach?: TeachLink[]; resetToken?: string }

const course = linearAlgebra
const COURSES = [linearAlgebra, algebra]
/** Demo student: never learned determinants, so everything built on them fails too. */
const DEMO = { missing: ['det', 'inverse', 'eigen', 'diag'] }
/** Sample classes for the teacher view: one lecture planted as weak in each. */
const CLASSES = [
  { course: linearAlgebra, weak: 'det', seed: 1 },
  { course: algebra, weak: 'fractions', seed: 1 },
]

const LAST_KEY = 'rootcause:last'

/** The last saved diagnosis (never the demo), or null. */
function readSaved(): { course: Course; history: Answer[] } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null')
    return saved?.course && Array.isArray(saved.history) ? saved : null
  } catch {
    return null
  }
}

/** Rebuilds the saved diagnosis by replaying its answers; null if there is none or it is unreadable. */
function restoreReport(): Extract<View, { name: 'report' }> | null {
  try {
    const saved = readSaved()
    if (!saved) return null
    const model = new DiagnosticModel(saved.course)
    for (const a of saved.history) model.observe(a.questionId, a.correct)
    return { name: 'report', model, history: saved.history }
  } catch {
    return null
  }
}

function saveReport(model: DiagnosticModel, history: Answer[], demo?: boolean) {
  if (demo) return
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ course: model.course, history }))
  } catch {
    // Storage blocked or full: the report still shows, it just will not survive a reload.
  }
}

/** The in-progress real diagnostic to pick up after a reload, or null. */
function resumedView(): View | null {
  const p = readProgress(COURSES)
  return p ? { name: 'quiz', key: Date.now(), course: p.course, initialHistory: p.history } : null
}

function lastSummary(): { title: string; questions: number } | undefined {
  const saved = readSaved()
  return saved ? { title: saved.course.title, questions: saved.history.length } : undefined
}

function unhash(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

function viewFromHash(): View {
  if (location.hash === '#how') return { name: 'how' }
  if (location.hash === '#notes') return { name: 'notes' }
  const resetLink = location.hash.match(/^#reset=([A-Za-z0-9_-]+)$/)
  if (resetLink) return { name: 'class', resetToken: resetLink[1] }
  if (location.hash === '#class') return { name: 'class' }
  if (location.hash === '#report') return restoreReport() ?? { name: 'landing' }
  const join = location.hash.match(/^#join=(.+)$/)
  if (join) return { name: 'landing', joinCode: unhash(join[1]) }
  // A new array each time, so the class view reacts to every teacher link.
  // #teach=CODE1.KEY1,CODE2.KEY2 (keys are base64url, so no commas or dots inside them).
  const teach = location.hash.match(/^#teach=(.+)$/)
  if (teach) {
    const links = teach[1]
      .split(',')
      .map((pair) => pair.match(/^([^.]+)\.(.+)$/))
      .flatMap((m) => (m ? [{ code: m[1], key: unhash(m[2]) }] : []))
    if (links.length) return { name: 'class', teach: links }
  }
  return { name: 'landing' }
}

export default function App() {
  if (location.hash === '#poster') return <Poster course={course} />
  return <MainApp />
}

function MainApp() {
  const [view, setView] = useState<View>(() => {
    const v = viewFromHash()
    return v.name === 'landing' && !v.joinCode ? (resumedView() ?? v) : v
  })
  const [join, setJoin] = useState<JoinInfo | null>(readJoin)
  const [submission, setSubmission] = useState<SubmitState | null>(null)

  useEffect(() => {
    const onHash = () => {
      const v = viewFromHash()
      // Navigating away from the quiz by its links ends the in-progress diagnostic.
      if (v.name !== 'quiz') clearProgress()
      setView(v)
    }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    scrollTo({ top: 0 })
    document.title =
      view.name === 'quiz'
        ? 'Diagnostic · RootCause'
        : view.name === 'report'
          ? 'Your diagnosis · RootCause'
          : view.name === 'how'
            ? 'How it works · RootCause'
            : view.name === 'notes'
              ? 'Your notes · RootCause'
              : view.name === 'class'
                ? 'Class view · RootCause'
                : 'RootCause: find the gap behind your mistakes'
  }, [view])

  const start = (c: Course = course, demo = false) => {
    if (location.hash) history.pushState(null, '', location.pathname)
    setView({ name: 'quiz', key: Date.now(), course: c, demo })
  }
  const home = () => {
    clearProgress()
    if (location.hash) history.pushState(null, '', location.pathname)
    setView({ name: 'landing' })
  }
  const send = (j: JoinInfo, studentCode: string) => {
    const className = j.className
    setSubmission({ status: 'sending', className, studentCode })
    submitResult(j.code, j.name, studentCode).then(
      () => setSubmission({ status: 'ok', className, studentCode }),
      (err: unknown) => {
        const message = err instanceof Error ? err.message : 'Could not send your result. Try again.'
        // The class is gone (removed or the code is wrong): forget the join so the next test is not sent there too.
        if (/No class with this code/.test(message)) {
          saveJoin(null)
          setJoin(null)
          setSubmission({
            status: 'error',
            className,
            studentCode,
            error: `${className} no longer exists, so your result was not sent. Your answers stay on this device.`,
          })
          return
        }
        setSubmission({ status: 'error', className, studentCode, error: message })
      },
    )
  }
  const finish = (model: DiagnosticModel, answers: Answer[], demo?: boolean, recheck?: { concept: string; before: number }) => {
    clearProgress()
    saveReport(model, answers, demo)
    // The demo report is not saved, so a #report URL would reopen a different saved report on reload.
    if (!demo) history.pushState(null, '', '#report')
    setView({ name: 'report', model, history: answers, demo, recheck })
    // A real diagnostic taken for the joined class goes to the teacher by itself.
    if (!demo && join && join.course === model.course.id) {
      send(join, encodeStudentCode(model.course, join.name, answers.map((h) => ({ questionId: h.questionId, correct: h.correct }))))
    } else {
      setSubmission(null)
    }
  }
  const leaveClass = () => {
    saveJoin(null)
    setJoin(null)
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-left">
          <button className="wordmark" onClick={home} aria-label="RootCause home">
            <LogoMark />
            <span>RootCause</span>
          </button>
          {view.name !== 'landing' && (
            <button
              className="btn btn-quiet btn-sm back-home"
              onClick={() => {
                if (view.name === 'quiz' && !window.confirm('Leave the diagnostic? Your answers so far will be lost.')) return
                home()
              }}
            >
              ← Main page
            </button>
          )}
        </div>
        <nav className="topnav" aria-label="Main">
          <a href="#notes" aria-current={view.name === 'notes' ? 'page' : undefined}>
            Your notes
          </a>
          <a href="#class" aria-current={view.name === 'class' ? 'page' : undefined}>
            For teachers
          </a>
          <a href="#how" aria-current={view.name === 'how' ? 'page' : undefined}>
            How it works
          </a>
          {view.name !== 'quiz' && (
            <button className="btn btn-quiet btn-sm" onClick={() => start()}>
              Start diagnostic
            </button>
          )}
        </nav>
      </header>

      <main id="main">
        {view.name === 'landing' && (
          <Landing
            key={view.joinCode ?? 'landing'}
            course={course}
            courses={COURSES}
            last={lastSummary()}
            joinCode={view.joinCode}
            onHome={home}
            onLeaveClass={leaveClass}
            onStart={(c) => start(c)}
            onDemo={() => start(course, true)}
            onJoin={(id, own) => {
              setJoin(readJoin())
              const c = own ?? COURSES.find((x) => x.id === id)
              if (c) start(c)
            }}
          />
        )}
        {view.name === 'quiz' && (
          <Quiz
            key={view.key}
            course={view.course}
            demo={view.demo ? DEMO : undefined}
            recheck={view.recheck}
            join={view.demo || view.fromDemo ? undefined : join ?? undefined}
            initialHistory={view.initialHistory}
            // Demo and re-check runs never write progress.
            onProgress={view.demo || view.recheck ? undefined : (h) => writeProgress(view.course.id, h)}
            onLeave={leaveClass}
            onFinish={(model, answers) =>
              finish(model, answers, view.demo || view.fromDemo, view.recheck && { concept: view.recheck.concept, before: view.recheck.before })
            }
          />
        )}
        {view.name === 'report' && (
          <Report
            model={view.model}
            history={view.history}
            demo={view.demo}
            recheck={view.recheck}
            teacherCode={!view.demo && COURSES.some((c) => c.id === view.model.course.id)}
            submission={submission}
            onRetrySubmit={() => {
              if (join && submission) send(join, submission.studentCode)
            }}
            onRestart={() => {
              clearProgress()
              start(view.model.course)
            }}
            onRecheck={(concept, before) => {
              if (location.hash) history.pushState(null, '', location.pathname)
              setView({ name: 'quiz', key: Date.now(), course: view.model.course, fromDemo: view.demo, recheck: { concept, prior: view.history, before } })
            }}
          />
        )}
        {view.name === 'how' && <HowItWorks course={course} onStart={() => start()} />}
        {view.name === 'notes' && <Notes onStart={(c) => start(c)} />}
        {view.name === 'class' && (
          <ClassView courses={CLASSES} onStart={(c) => start(c)} teach={view.teach} resetToken={view.resetToken} />
        )}
      </main>

      <footer className="footer">
        <span>RootCause · built for Ryze Hacks 2026, AI in Education</span>
      </footer>
    </div>
  )
}

