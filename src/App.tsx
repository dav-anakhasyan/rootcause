import { useEffect, useState } from 'react'
import { linearAlgebra } from './courses/linearAlgebra'
import { algebra } from './courses/algebra'
import type { DiagnosticModel } from './engine/model'
import type { Course } from './engine/types'
import { Landing } from './views/Landing'
import { Quiz, type Answer } from './views/Quiz'
import { Report } from './views/Report'
import { HowItWorks } from './views/HowItWorks'
import { Notes } from './views/Notes'
import { Poster } from './views/Poster'
import { ClassView } from './views/ClassView'
import './App.css'

type View =
  | { name: 'landing' }
  | { name: 'quiz'; key: number; course: Course; demo?: boolean }
  | { name: 'report'; model: DiagnosticModel; history: Answer[]; demo?: boolean }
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

function viewFromHash(): View {
  if (location.hash === '#how') return { name: 'how' }
  if (location.hash === '#notes') return { name: 'notes' }
  if (location.hash === '#class') return { name: 'class' }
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

  return (
    <div className="shell">
      <header className="topbar">
        <button className="wordmark" onClick={home} aria-label="RootCause home">
          <Logo />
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
        {view.name === 'landing' && <Landing course={course} courses={COURSES} onStart={(c) => start(c)} onDemo={() => start(course, true)} />}
        {view.name === 'quiz' && (
          <Quiz
            key={view.key}
            course={view.course}
            demo={view.demo ? DEMO : undefined}
            onFinish={(model, history) => setView({ name: 'report', model, history, demo: view.demo })}
          />
        )}
        {view.name === 'report' && (
          <Report model={view.model} history={view.history} demo={view.demo} onRestart={() => start(view.model.course)} />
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

function Logo() {
  // A small prerequisite graph; the circled node at the bottom is the root cause.
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path
        d="M7.6 13.1 L4.5 10 M14.4 13.1 L17.5 10 M4.5 10 L11 3.5 M17.5 10 L11 3.5"
        stroke="var(--ink)"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="11" cy="3.5" r="2.2" fill="var(--ink)" />
      <circle cx="4.5" cy="10" r="2.2" fill="var(--ink)" />
      <circle cx="17.5" cy="10" r="2.2" fill="var(--ink)" />
      <circle cx="11" cy="16.5" r="2.5" fill="var(--pen)" />
      <circle cx="11" cy="16.5" r="4" fill="none" stroke="var(--pen)" strokeWidth="1.1" />
    </svg>
  )
}
