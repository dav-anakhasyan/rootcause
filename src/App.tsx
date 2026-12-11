import { useEffect, useState } from 'react'
import { linearAlgebra } from './courses/linearAlgebra'
import { algebra } from './courses/algebra'
import { DiagnosticModel } from './engine/model'
import type { Course } from './engine/types'
import { Landing } from './views/Landing'
import { Quiz, type Answer } from './views/Quiz'
import { Report } from './views/Report'
import { HowItWorks } from './views/HowItWorks'
import { Notes } from './views/Notes'
import { Poster } from './views/Poster'
import { ClassView } from './views/ClassView'
import { LogoMark } from './components/LogoMark'
import './App.css'

type View =
  | { name: 'landing' }
  | { name: 'quiz'; key: number; course: Course; demo?: boolean; fromDemo?: boolean; recheck?: { concept: string; prior: Answer[]; before: number } }
  | { name: 'report'; model: DiagnosticModel; history: Answer[]; demo?: boolean; recheck?: { concept: string; before: number } }
  | { name: 'how' }
  | { name: 'notes' }
  | { name: 'class' }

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

function lastSummary(): { title: string; questions: number } | undefined {
  const saved = readSaved()
  return saved ? { title: saved.course.title, questions: saved.history.length } : undefined
}

function viewFromHash(): View {
  if (location.hash === '#how') return { name: 'how' }
  if (location.hash === '#notes') return { name: 'notes' }
  if (location.hash === '#class') return { name: 'class' }
  if (location.hash === '#report') return restoreReport() ?? { name: 'landing' }
  return { name: 'landing' }
}

export default function App() {
  if (location.hash === '#poster') return <Poster course={course} />
  return <MainApp />
}

function MainApp() {
  const [view, setView] = useState<View>(viewFromHash)

  useEffect(() => {
    const onHash = () => setView(viewFromHash())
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
    if (location.hash) history.pushState(null, '', location.pathname)
    setView({ name: 'landing' })
  }
  const finish = (model: DiagnosticModel, answers: Answer[], demo?: boolean, recheck?: { concept: string; before: number }) => {
    saveReport(model, answers, demo)
    // The demo report is not saved, so a #report URL would reopen a different saved report on reload.
    if (!demo) history.pushState(null, '', '#report')
    setView({ name: 'report', model, history: answers, demo, recheck })
  }

  return (
    <div className="shell">
      <header className="topbar">
        <button className="wordmark" onClick={home} aria-label="RootCause home">
          <LogoMark />
          <span>RootCause</span>
        </button>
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
          <Landing course={course} courses={COURSES} last={lastSummary()} onStart={(c) => start(c)} onDemo={() => start(course, true)} />
        )}
        {view.name === 'quiz' && (
          <Quiz
            key={view.key}
            course={view.course}
            demo={view.demo ? DEMO : undefined}
            recheck={view.recheck}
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
            onRestart={() => start(view.model.course)}
            onRecheck={(concept, before) => {
              if (location.hash) history.pushState(null, '', location.pathname)
              setView({ name: 'quiz', key: Date.now(), course: view.model.course, fromDemo: view.demo, recheck: { concept, prior: view.history, before } })
            }}
          />
        )}
        {view.name === 'how' && <HowItWorks course={course} onStart={() => start()} />}
        {view.name === 'notes' && <Notes onStart={(c) => start(c)} />}
        {view.name === 'class' && <ClassView courses={CLASSES} onStart={(c) => start(c)} />}
      </main>

      <footer className="footer">
        <span>RootCause · built for Ryze Hacks 2026, AI in Education</span>
        <a href="#how">Method &amp; evaluation</a>
      </footer>
    </div>
  )
}

