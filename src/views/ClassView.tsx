import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { MathText } from '../components/MathText'
import { classFromResults, simulateClass, type ClassSummary, type StudentResult } from '../engine/classroom'
import { descendants } from '../engine/diagnosis'
import { decodeStudentCode } from '../engine/studentCode'
import type { Course } from '../engine/types'
import { readCustomCourse } from '../lib/customCourse'
import { Notes } from './Notes'
import { classInfo, formatCode, submitResult, type ClassSubmission } from '../lib/classApi'
import { readClasses } from '../lib/classApi'
import {
  addClass,
  clearTeacher,
  createClass,
  getAccount,
  isExpired,
  listClass,
  login,
  logout,
  moveDeviceClasses,
  readTeacher,
  requestReset,
  resetPassword,
  resetWithToken,
  removeClass,
  savePendingTeach,
  saveTeacher,
  signup,
  takePendingTeach,
  type ClassDetail,
  type Teacher,
  type TeacherClass,
  type TeachLink,
} from '../lib/teacherApi'

const pct = (x: number) => `${Math.round(x * 100)}%`
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback)

/** Lower case with accents removed, so "emile" finds "Émile". */
const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const CLASS_KEY = 'rootcause:class'
type SortKey = 'name' | 'confidence' | 'date'

/** Codes the teacher pasted last time, or '' if none. */
function readCodes(): string {
  try {
    return localStorage.getItem(CLASS_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveCodes(text: string) {
  try {
    localStorage.setItem(CLASS_KEY, text)
  } catch {
    // Storage blocked or full: the codes just will not survive a reload.
  }
}

interface Props {
  courses: { course: Course; weak: string; seed: number }[]
  onStart: (course: Course) => void
  /** From a teacher link (#teach=CODE.KEY,CODE.KEY): add those classes to the account and open the first. */
  teach?: TeachLink[]
  /** From a password reset link in the email (#reset=TOKEN). */
  resetToken?: string
}

export function ClassView({ courses, onStart, teach, resetToken }: Props) {
  const [sample, setSample] = useState(false)
  const [teacher, setTeacher] = useState<Teacher | null>(readTeacher)
  /** The recovery code of a teacher who just signed up or reset: shown once, then forgotten here. */
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null)
  const localClasses = teacher ? [] : readClasses()
  const [classes, setClasses] = useState<TeacherClass[]>([])
  const [selectedCode, setSelectedCode] = useState('')
  const [teachError, setTeachError] = useState('')
  const [notice, setNotice] = useState('')
  const courseList = useMemo(() => courses.map((c) => c.course), [courses])
  const selected = classes.find((c) => c.code === selectedCode) ?? classes[0]

  /** The session is gone (logged out, or the token expired): back to the login form. */
  const signedOut = useCallback((message = '') => {
    clearTeacher()
    setTeacher(null)
    setClasses([])
    setSelectedCode('')
    setNotice(message)
  }, [])

  const expired = useCallback(() => signedOut('Please log in again.'), [signedOut])

  /** Reloads the account's classes. select opens that class; otherwise the open one stays if it still exists. */
  const refresh = async (token: string, select?: string) => {
    try {
      const me = await getAccount(token)
      setClasses(me.classes)
      setSelectedCode((prev) => {
        const want = select ?? prev
        return me.classes.some((c) => c.code === want) ? want : (me.classes[0]?.code ?? '')
      })
    } catch (e) {
      if (isExpired(e)) signedOut('Please log in again.')
      else setTeachError(messageOf(e, 'Could not load your classes.'))
    }
  }

  /** Adds the classes from teacher links to the account, then opens the first. Logged out: kept for after the next login. */
  const openLinked = async (token: string, links: TeachLink[]) => {
    let first: string | undefined
    const failures: string[] = []
    for (let i = 0; i < links.length; i++) {
      try {
        const rec = await addClass(token, links[i].code, links[i].key)
        first ??= rec.code
      } catch (e) {
        if (isExpired(e)) {
          savePendingTeach(links.slice(i))
          signedOut('Please log in again.')
          return
        }
        failures.push(messageOf(e, 'Could not open that class.'))
      }
    }
    await refresh(token, first)
    if (failures.length) setTeachError(failures.join(' '))
  }

  /** After login or signup: keep the session, move this device's old classes over, then open pending links. */
  const signedIn = async (t: Teacher) => {
    // The recovery code is shown once and never stored in this browser.
    const { recoveryCode, ...stored } = t
    saveTeacher(stored)
    setNewRecoveryCode(recoveryCode ?? null)
    setTeacher(stored)
    setNotice('')
    setTeachError('')
    const failed = await moveDeviceClasses(t.token)
    const pending = takePendingTeach()
    if (pending.length) await openLinked(t.token, pending)
    else await refresh(t.token)
    if (failed) {
      setTeachError(
        `Could not move ${failed} class${failed === 1 ? '' : 'es'} from this device to your account. ${failed === 1 ? 'It stays' : 'They stay'} on this device; log in again to retry.`,
      )
    }
  }

  const logOut = async () => {
    if (teacher) await logout(teacher.token)
    signedOut()
  }

  useEffect(() => {
    const t = readTeacher()
    if (!teach) {
      if (t) refresh(t.token)
      return
    }
    history.replaceState(null, '', location.pathname)
    if (t) openLinked(t.token, teach)
    else {
      savePendingTeach(teach)
      setNotice(
        teach.length > 1
          ? 'Log in to open the classes from this teacher link.'
          : 'Log in to open the class from this teacher link.',
      )
    }
    // Runs once per teacher link; the helpers only read storage and set state.
  }, [teach])

  if (sample) {
    return (
      <div className="report class">
        <SampleClass courses={courses} onStart={onStart} onBack={() => setSample(false)} />
      </div>
    )
  }

  const selectedCourse = selected && (selected.courseData ?? courseList.find((c) => c.id === selected.course))

  return (
    <div className="report class">
      <section className="class-intro">
        <h1 className="display">See what your class needs to re-learn.</h1>
        <p className="lede">
          Your students take a five-minute test. RootCause finds the topic behind each student's mistakes and shows you
          which topic to re-teach, or which groups to form.
        </p>
        <ol className="class-steps">
          <li>
            <strong>Create a class and pick the subject.</strong>
          </li>
          <li>
            <strong>Give students the class code or link.</strong> They type their name and take the test.
          </li>
          <li>
            <strong>Results appear here,</strong> in the class's table.
          </li>
        </ol>
      </section>

      {teachError && (
        <p role="alert" className="notes-error">
          {teachError}
        </p>
      )}

      {teacher ? (
        <>
          <section className="teacher-bar" aria-label="Account">
            <p>
              Signed in as <strong>{teacher.username}</strong>
            </p>
            <button className="btn-text" onClick={logOut}>
              Log out
            </button>
          </section>

          {newRecoveryCode && (
            <section className="teacher-card" aria-labelledby="recovery-h">
              <h2 id="recovery-h" className="section-title">
                Save your recovery code
              </h2>
              <p className="section-lede">
                If you forget your password, enter this code on the login form to set a new one. It is shown only once.
                Write it down or keep it somewhere safe.
              </p>
              <p>
                <code className="share-code" aria-label="Recovery code">{newRecoveryCode}</code>
              </p>
              <button className="btn btn-primary btn-sm" onClick={() => setNewRecoveryCode(null)}>
                I saved it
              </button>
            </section>
          )}

          {classes.length > 0 && (
            <section aria-labelledby="classes-h">
              <h2 id="classes-h" className="section-title">
                Your classes
              </h2>
              <div className="class-list">
                {classes.map((c) => {
                  const on = c.code === selected?.code
                  return (
                    <button
                      key={c.code}
                      className={`class-chip${on ? ' is-on' : ''}`}
                      aria-pressed={on}
                      onClick={() => setSelectedCode(c.code)}
                    >
                      {c.name} <span className="class-chip-code mono">{formatCode(c.code)}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {selected &&
            (selectedCourse ? (
              <ClassPanel
                key={selected.code}
                record={selected}
                course={selectedCourse}
                token={teacher.token}
                onRemoved={() => setClasses((prev) => prev.filter((c) => c.code !== selected.code))}
                onExpired={expired}
              />
            ) : (
              <p className="section-lede">This class uses a subject this page does not have.</p>
            ))}

          <CreateClass
            token={teacher.token}
            courses={courseList}
            ownCourse={readCustomCourse()}
            onCreated={(rec) => {
              setClasses((prev) => [...prev.filter((c) => c.code !== rec.code), rec])
              setSelectedCode(rec.code)
            }}
            onExpired={expired}
          />
        </>
      ) : (
        <>
          {localClasses.length > 0 && (
            <p role="status" className="section-lede">
              {localClasses.length} {localClasses.length === 1 ? 'class' : 'classes'} saved in this browser:{' '}
              {localClasses.map((c) => c.name).join(', ')}. Log in or create an account here to keep them in your account.
            </p>
          )}
          {resetToken ? (
            <ResetFromLink token={resetToken} onDone={signedIn} />
          ) : (
            <TeacherAuth notice={notice} onAuthed={signedIn} />
          )}
        </>
      )}

      <section className="old-way">
        <details>
          <summary className="btn-text old-way-summary">No account? Paste your students' codes instead</summary>
          <MyClass courses={courseList} />
        </details>
      </section>

      <div className="report-actions">
        <button className="btn-text" onClick={() => setSample(true)}>
          {teacher ? 'No students yet? See an example class' : 'No account yet? See an example class'}
        </button>
      </div>
    </div>
  )
}

/** Copies a value and says so for a moment. Blocked clipboard: nothing happens, the user copies by hand. */
function CopyButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  return (
    <button
      className="btn btn-quiet btn-sm"
      onClick={async () => {
        let ok = false
        try {
          await navigator.clipboard.writeText(value)
          ok = true
        } catch {
          // Clipboard API blocked: try the older copy command.
          const ta = document.createElement('textarea')
          ta.value = value
          ta.setAttribute('readonly', '')
          ta.style.position = 'fixed'
          ta.style.opacity = '0'
          document.body.appendChild(ta)
          ta.select()
          ok = document.execCommand('copy')
          document.body.removeChild(ta)
        }
        setState(ok ? 'copied' : 'failed')
        setTimeout(() => setState('idle'), 2500)
      }}
    >
      {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy blocked: copy by hand' : label}
    </button>
  )
}

/** Newest result per student name (the server lists newest first); codes that fail to decode are skipped. */
function latestResults(course: Course, submissions: ClassSubmission[]) {
  const seen = new Set<string>()
  return submissions
    .flatMap((s) => {
      try {
        return [decodeStudentCode(s.studentCode, [course])]
      } catch {
        return []
      }
    })
    .filter((d) => {
      const key = d.name.trim().toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((d) => ({ name: d.name, answers: d.answers, takenAt: d.takenAt }))
}

/** One class: its code, the results from the server (refreshed), and the class summary. */
function ClassPanel({
  record,
  course,
  token,
  onRemoved,
  onExpired,
}: {
  record: TeacherClass
  course: Course
  token: string
  onRemoved: () => void
  onExpired: () => void
}) {
  const [list, setList] = useState<ClassDetail | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [updated, setUpdated] = useState<Date | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setList(await listClass(token, record.code))
      setUpdated(new Date())
      setError('')
    } catch (e) {
      if (isExpired(e)) onExpired()
      else setError(messageOf(e, 'Could not load this class.'))
    } finally {
      setLoading(false)
    }
  }, [token, record.code, onExpired])

  useEffect(() => {
    load()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, 30000)
    return () => clearInterval(timer)
  }, [load])

  const results = useMemo(() => (list ? latestResults(course, list.submissions) : []), [course, list])
  const cls = useMemo(() => (results.length ? classFromResults(course, results) : null), [course, results])

  const remove = async () => {
    if (!window.confirm("Remove this class from your account? Students' results stay saved, but you won't see them here.")) return
    try {
      await removeClass(token, record.code)
      onRemoved()
    } catch (e) {
      if (isExpired(e)) onExpired()
      else setError(messageOf(e, 'Could not remove this class. Try again.'))
    }
  }

  return (
    <section className="class-panel" aria-labelledby="class-h">
      <div>
        <p className="report-kicker">{course.title}</p>
        <h2 id="class-h" className="section-title">
          {record.name}
        </h2>
      </div>
      <p className="class-code">{formatCode(record.code)}</p>
      <div className="class-actions">
        <CopyButton value={formatCode(record.code)} label="Copy code" />
        <CopyButton value={location.origin + '/#join=' + record.code} label="Copy invite link" />
      </div>
      <p className="section-lede">Students open the link, or enter the code on the RootCause home page.</p>

      <div className="class-actions">
        <button className="btn btn-quiet btn-sm" onClick={load} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
        {updated && (
          <span className="class-meta">Updated {updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        )}
        <button className="btn-text" onClick={remove}>
          Remove class
        </button>
      </div>
      {error && (
        <p role="alert" className="notes-error">
          {error}
        </p>
      )}

      {cls ? (
        <div className="class-summary">
          <ClassSummaryView course={course} cls={cls} simulated={false} headingLevel="h2" />
        </div>
      ) : (
        list && (
          <p className="section-lede">
            No results yet. When a student finishes the test with code {formatCode(record.code)}, they appear here.
          </p>
        )
      )}
    </section>
  )
}

/** The teacher login card: log in, or create an account. */
function TeacherAuth({ notice, onAuthed }: { notice: string; onAuthed: (t: Teacher) => void }) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const isNew = mode === 'signup'
  const isReset = mode === 'reset'
  const wrongLogin = mode === 'login' && error === 'Wrong username or password.'

  const pick = (next: 'login' | 'signup' | 'reset') => {
    setMode(next)
    setError('')
  }

  /** Switches to Create account, keeping the typed username and clearing the password. */
  const createInstead = () => {
    pick('signup')
    setPassword('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (isReset) {
      if (!name || !recoveryCode.trim() || !password) {
        setError('Enter your username, recovery code and a new password.')
        return
      }
    } else if (!name || !password) {
      setError('Enter a username and password.')
      return
    } else if (isNew && !email.trim()) {
      setError('Enter your email. It is needed to reset your password.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const t = isReset
        ? await resetPassword(name, recoveryCode, password)
        : isNew
          ? await signup(name, password, email.trim())
          : await login(name, password)
      setPassword('')
      setRecoveryCode('')
      onAuthed(t)
    } catch (err) {
      setError(messageOf(err, 'Could not log in. Try again.'))
      setBusy(false)
    }
  }

  return (
    <section className="teacher-card" aria-labelledby="account-h">
      <h2 id="account-h" className="section-title">
        Teacher account
      </h2>
      {notice && <p className="section-lede">{notice}</p>}
      {isReset ? (
        <p className="section-lede">
          Enter the recovery code you saved when you created the account (or from your last reset), then choose a new
          password. You stay logged in on this device.{' '}
          <button type="button" className="btn-text" onClick={() => pick('login')}>
            Back to log in
          </button>
        </p>
      ) : (
        <div className="seg" role="tablist" aria-label="Account">
          <button role="tab" aria-selected={!isNew} className={`seg-btn${isNew ? '' : ' is-on'}`} onClick={() => pick('login')}>
            Log in
          </button>
          <button role="tab" aria-selected={isNew} className={`seg-btn${isNew ? ' is-on' : ''}`} onClick={() => pick('signup')}>
            Create account
          </button>
        </div>
      )}
      <form className="share teacher-form" onSubmit={submit}>
        <div className="share-field">
          <label htmlFor="teacher-username">Username</label>
          <input
            id="teacher-username"
            autoComplete="username"
            maxLength={60}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            aria-describedby={isNew ? 'username-hint' : undefined}
          />
          {isNew && <p className="field-hint" id="username-hint">3 to 32 letters, numbers, dots, dashes or underscores.</p>}
        </div>
        {isReset && (
          <div className="share-field">
            <label htmlFor="teacher-recovery">Recovery code</label>
            <input
              id="teacher-recovery"
              autoComplete="off"
              maxLength={40}
              placeholder="ABCD-EFGH-JKMN-PQRS"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
            />
          </div>
        )}
        <div className="share-field">
          <label htmlFor="teacher-password">{isReset ? 'New password' : 'Password'}</label>
          <input
            id="teacher-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete={isNew || isReset ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={isNew ? 'password-hint' : undefined}
          />
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            aria-pressed={showPassword}
            onClick={() => setShowPassword((on) => !on)}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
          {isNew && <p className="field-hint" id="password-hint">At least 8 characters.</p>}
        </div>
        {isNew && (
          <div className="share-field">
            <label htmlFor="teacher-email">Email (needed to reset your password)</label>
            <input
              id="teacher-email"
              type="email"
              required
              autoComplete="email"
              maxLength={254}
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        )}
        {isNew && (
          <p className="section-lede">
            After you create the account you get a recovery code. Keep it: it lets you reset your password even without your email.
          </p>
        )}
        {mode === 'login' && (
          <p className="section-lede">
            <button type="button" className="btn-text" onClick={() => pick('reset')}>
              Forgot password?
            </button>
          </p>
        )}
        {error && (
          <p role="alert" className="notes-error">
            {error}
          </p>
        )}
        {wrongLogin && (
          <p className="section-lede">
            No account yet?{' '}
            <button type="button" className="btn-text" onClick={createInstead}>
              Create one
            </button>
          </p>
        )}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {isReset ? 'Set new password' : isNew ? 'Create account' : 'Log in'}
        </button>
      </form>
      {isReset && <EmailResetLink />}
    </section>
  )
}

const CUSTOM_OPTION = 'my-notes-course'
const NEW_NOTES_OPTION = 'new-notes-course'

/** Asks for a reset link by email. Same answer whether or not the account exists. */
function EmailResetLink() {
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!username.trim() || !email.trim()) {
      setError('Enter your username and email.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await requestReset(username.trim(), email.trim())
      setDone(true)
    } catch (err) {
      setError(messageOf(err, 'Could not send the link. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <p role="status" className="section-lede">
        If that username has this email, a reset link is on its way. The link works for 30 minutes.
      </p>
    )
  return (
    <form className="share teacher-form" onSubmit={submit}>
      <p className="section-lede">Or get a reset link by email (only if you added an email when you created the account).</p>
      <div className="share-field">
        <label htmlFor="reset-email-user">Username</label>
        <input id="reset-email-user" autoComplete="username" maxLength={60} value={username} onChange={(e) => setUsername(e.target.value)} />
      </div>
      <div className="share-field">
        <label htmlFor="reset-email-addr">Email</label>
        <input id="reset-email-addr" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {error && (
        <p role="alert" className="notes-error">
          {error}
        </p>
      )}
      <button className="btn btn-quiet" type="submit" disabled={busy}>
        Email me a reset link
      </button>
    </form>
  )
}

/** Opened from the email link: choose a new password. */
function ResetFromLink({ token, onDone }: { token: string; onDone: (t: Teacher) => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const t = await resetWithToken(token, password)
      setPassword('')
      history.replaceState(null, '', location.pathname)
      onDone(t)
    } catch (err) {
      setError(messageOf(err, 'Could not reset the password.'))
      setBusy(false)
    }
  }

  return (
    <section className="teacher-card" aria-labelledby="reset-link-h">
      <h2 id="reset-link-h" className="section-title">
        Choose a new password
      </h2>
      <form className="share teacher-form" onSubmit={submit}>
        <div className="share-field">
          <label htmlFor="reset-link-password">New password</label>
          <input
            id="reset-link-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="notes-error">
            {error}
          </p>
        )}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          Set new password
        </button>
      </form>
    </section>
  )
}

function CreateClass({
  token,
  courses,
  ownCourse,
  onCreated,
  onExpired,
}: {
  token: string
  courses: Course[]
  /** The course the teacher built from their notes on this device, if any. */
  ownCourse: Course | null
  onCreated: (rec: TeacherClass) => void
  onExpired: () => void
}) {
  const [name, setName] = useState('')
  const [courseId, setCourseId] = useState(courses[0].id)
  const [built, setBuilt] = useState<Course | null>(ownCourse)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function onNotesBuilt(c: Course) {
    setBuilt(c)
    setCourseId(CUSTOM_OPTION)
    setError('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) {
      setError('Give the class a name, for example 5B Algebra.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if ((courseId === CUSTOM_OPTION && !built) || courseId === NEW_NOTES_OPTION) {
        setError('First build your course from your notes, then come back to create the class.')
        setBusy(false)
        return
      }
      const own = courseId === CUSTOM_OPTION && built ? built : null
      onCreated(own ? await createClass(token, clean, 'custom', own) : await createClass(token, clean, courseId))
      setName('')
    } catch (err) {
      if (isExpired(err)) onExpired()
      else setError(messageOf(err, 'Could not create the class. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="create-h">
      <h2 id="create-h" className="section-title">
        Create a class
      </h2>
      <form className="share" onSubmit={submit}>
        <div className="share-row">
          <div className="share-field">
            <label htmlFor="class-name">Class name</label>
            <input
              id="class-name"
              maxLength={60}
              placeholder="e.g. 5B Algebra"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="share-field">
            <label htmlFor="class-course">Subject</label>
            <select
              id="class-course"
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value)
                setError('')
              }}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
              {built && <option value={CUSTOM_OPTION}>{`My course from notes: ${built.title}`}</option>}
              <option value={built ? NEW_NOTES_OPTION : CUSTOM_OPTION}>
                {built ? 'Any other subject (build a new course from notes)' : 'Any other subject (build it from your notes)'}
              </option>
            </select>
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            Create class
          </button>
        </div>
        {courseId === CUSTOM_OPTION && built && (
          <div className="class-notes">
            <p className="section-lede">
              {`Your course "${built.title}" is ready. Enter the class name and press Create class.`}
            </p>
          </div>
        )}
        {((courseId === CUSTOM_OPTION && !built) || courseId === NEW_NOTES_OPTION) && (
          <div className="class-notes">
            <p className="section-lede">
              Paste your notes or upload a file below, then press Build my diagnostic. The class is created after that.
            </p>
            <Notes onBuilt={onNotesBuilt} />
          </div>
        )}
        {error && (
          <p role="alert" className="notes-error">
            {error}
          </p>
        )}
      </form>
    </section>
  )
}

function SampleClass({ courses, onStart, onBack }: Props & { onBack: () => void }) {
  const [k, setK] = useState(0)
  const { course, weak, seed } = courses[k]
  const cls = useMemo(() => simulateClass(course, { weak, seed }), [course, weak, seed])

  return (
    <>
      <div className="demo-banner" role="note">
        <span>
          <strong>Example class.</strong> 28 simulated students, not real data.
        </span>
        <div className="class-mode">
          <div className="seg" role="tablist" aria-label="Course">
            {courses.map((c, i) => (
              <button
                key={c.course.id}
                role="tab"
                aria-selected={k === i}
                className={`seg-btn${k === i ? ' is-on' : ''}`}
                onClick={() => setK(i)}
              >
                {c.course.title}
              </button>
            ))}
          </div>
        </div>
        <button className="btn-text" onClick={onBack}>
          Back to my class
        </button>
      </div>
      <ClassSummaryView course={course} cls={cls} simulated headingLevel="h1" onStart={onStart} />
    </>
  )
}

/** Parses the pasted codes: one per line, blank lines ignored, bad lines reported with their line number. */
function parseCodes(text: string, courses: Course[]) {
  const errors: string[] = []
  const decoded: (ReturnType<typeof decodeStudentCode> & { raw: string })[] = []
  const seenCodes = new Set<string>()
  text.split('\n').forEach((line, i) => {
    if (!line.trim()) return
    const token = line.match(/RC1-[A-Za-z0-9_-]+/)?.[0]
    if (token) {
      if (seenCodes.has(token)) {
        errors.push(`Line ${i + 1}: the same code again, counted once`)
        return
      }
      seenCodes.add(token)
    }
    try {
      decoded.push({ ...decodeStudentCode(line, courses), raw: token ?? line.trim() })
    } catch (e) {
      errors.push(`Line ${i + 1}: ${e instanceof Error ? e.message : 'This code is damaged'}`)
    }
  })
  // A class is one course: keep the course with the most codes.
  const perCourse = new Map<Course, number>()
  for (const d of decoded) perCourse.set(d.course, (perCourse.get(d.course) ?? 0) + 1)
  const course = [...perCourse].sort((a, b) => b[1] - a[1])[0]?.[0]
  const valid = decoded.filter((d) => d.course === course)
  const ignoredTitle = [...new Set(decoded.filter((d) => d.course !== course).map((d) => d.course.title))].join(', ')
  const seen = new Map<string, number>()
  const results = valid.map((d) => {
    const k = seen.get(d.name) ?? 0
    seen.set(d.name, k + 1)
    return { name: k ? `${d.name} (${k + 1})` : d.name, answers: d.answers, takenAt: d.takenAt }
  })
  return {
    course,
    results,
    raws: valid.map((d) => d.raw),
    errors,
    ignored: decoded.length - valid.length,
    ignoredTitle,
  }
}

function MyClass({ courses }: { courses: Course[] }) {
  const [text, setText] = useState(readCodes)
  const [shown, setShown] = useState(readCodes)
  const parsed = useMemo(() => parseCodes(shown, courses), [shown, courses])
  const cls = useMemo(() => (parsed.course ? classFromResults(parsed.course, parsed.results) : null), [parsed])
  const [classCode, setClassCode] = useState(() => readClasses()[0]?.code ?? '')
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')

  async function saveToClass() {
    if (!parsed.course || parsed.raws.length === 0) return
    setSaving(true)
    setSaveMsg('')
    try {
      const info = await classInfo(classCode)
      if (info.course !== parsed.course.id) {
        setSaveMsg(`That class is for another subject. These codes are for ${parsed.course.title}.`)
        return
      }
      let saved = 0
      for (const raw of parsed.raws) {
        await submitResult(classCode, info.name, raw)
        saved++
      }
      setSaveMsg(`Saved ${saved} student${saved === 1 ? '' : 's'} to class ${formatCode(classCode.replace(/[^A-Z0-9]/gi, '').toUpperCase())}. Open it under Your classes.`)
      setText('')
      setShown('')
      saveCodes('')
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : 'Could not save. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="class-paste">
        <p className="class-privacy">
          Pasted codes hold only a name and answers, and stay in this browser. Results from a class link are kept on the
          server.
        </p>
        <label htmlFor="class-codes" className="class-label">
          Students' codes, one per line
        </label>
        <textarea
          id="class-codes"
          className="class-codes"
          rows={5}
          placeholder="RC1-…"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            saveCodes(e.target.value)
          }}
        />
        <div className="report-actions">
          <button className="btn btn-primary" onClick={() => setShown(text)}>
            Show my class
          </button>
          <button
            className="btn-text"
            onClick={() => {
              setText('')
              setShown('')
              saveCodes('')
            }}
          >
            Clear
          </button>
        </div>
        {parsed.course && parsed.raws.length > 0 && (
          <div className="report-actions">
            <label htmlFor="save-class-code" className="class-label">
              Class code
            </label>
            <input
              id="save-class-code"
              className="class-codes"
              style={{ minHeight: 0, height: 'auto', maxWidth: '12rem' }}
              placeholder="ABC-DEF"
              value={classCode}
              onChange={(e) => setClassCode(e.target.value)}
            />
            <button className="btn btn-primary" disabled={saving || !classCode.trim()} onClick={saveToClass}>
              {saving ? 'Saving…' : 'Save these to my class'}
            </button>
          </div>
        )}
        {saveMsg && (
          <p role="status" className="section-lede">
            {saveMsg}
          </p>
        )}
        {parsed.errors.length > 0 && (
          <ul className="class-errors" role="alert">
            {parsed.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        {parsed.ignored > 0 && (
          <p className="section-lede">
            Ignored {parsed.ignored} codes for {parsed.ignoredTitle}.
          </p>
        )}
      </div>
      {cls && parsed.course ? (
        <ClassSummaryView course={parsed.course} cls={cls} simulated={false} headingLevel="h2" />
      ) : (
        <p className="section-lede">
          Ask each student to finish the diagnostic and press “Copy code for my teacher” at the end of their report. Then
          paste the codes here.
        </p>
      )}
    </>
  )
}

/** The class summary, shared by the sample class (simulated) and a real class. */
function ClassSummaryView({
  course,
  cls,
  simulated,
  headingLevel,
  onStart,
}: {
  course: Course
  cls: ClassSummary
  simulated: boolean
  /** The headline: h1 when it is the page's only heading, h2 under the intro. */
  headingLevel: 'h1' | 'h2'
  onStart?: (course: Course) => void
}) {
  const Heading = headingLevel
  const byId = new Map(course.concepts.map((c) => [c.id, c]))
  const qById = new Map(course.questions.map((q) => [q.id, q]))
  const byName = new Map(cls.students.map((s) => [s.name, s]))
  // A topic id from a result that is not in this course: show the id instead of crashing the page.
  const name = (id: string) => byId.get(id)?.name ?? id
  const n = cls.students.length
  const howMany = (k: number) => `${k} student${k === 1 ? '' : 's'}`
  const [top, second] = cls.causes
  const focus = cls.focus
  const maxCount = top?.count ?? 1
  const circled = (id: string) =>
    focus === 'whole-class'
      ? id === top?.id
      : focus === 'groups' && (cls.causes.find((c) => c.id === id)?.count ?? 0) >= 2
  const rootProb = Object.fromEntries(course.concepts.map((c) => [c.id, circled(c.id) ? 1 : 0]))
  const rank = new Map(cls.causes.map((c, i) => [c.id, i]))
  const order = (id?: string) => (id ? (rank.get(id) ?? cls.causes.length) : cls.causes.length)
  const students = [...cls.students].sort(
    (a, b) => order(a.rootGaps[0]) - order(b.rootGaps[0]) || b.confidence - a.confidence,
  )
  const [query, setQuery] = useState('')
  const needle = fold(query.trim())
  /** 'all', 'none' (no gap), or a topic id from cls.causes. */
  const [filter, setFilter] = useState('all')
  const activeFilter = filter === 'all' || filter === 'none' || cls.causes.some((c) => c.id === filter) ? filter : 'all'
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>(null)
  const toggleSort = (key: SortKey) =>
    setSort((prev) => (prev?.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  const ariaSort = (key: SortKey) =>
    sort?.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
  const sortMark = (key: SortKey) => (sort?.key === key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ' ↕')
  const matching = students.filter(
    (s) =>
      (activeFilter === 'all' ||
        (activeFilter === 'none' ? s.rootGaps.length === 0 : s.rootGaps.includes(activeFilter))) &&
      (!needle || fold(s.name).includes(needle)),
  )
  const shown = sort
    ? [...matching].sort((a, b) => {
        const sign = sort.dir === 'asc' ? 1 : -1
        if (sort.key === 'name') return sign * a.name.localeCompare(b.name)
        if (sort.key === 'confidence') return sign * (a.confidence - b.confidence)
        const da = a.takenAt?.getTime()
        const db = b.takenAt?.getTime()
        if (da === undefined || db === undefined) return da === db ? 0 : da === undefined ? 1 : -1
        return sign * (da - db)
      })
    : matching
  const teach = cls.causes.filter((c) => c.count >= 2)
  const alone = cls.causes
    .filter((c) => c.count === 1)
    .sort((a, b) => name(a.id).localeCompare(name(b.id)))
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [detail, setDetail] = useState<StudentResult | null>(null)
  const openStudent = (s: StudentResult) => {
    setDetail(s)
    dialogRef.current?.showModal()
  }
  const closeDialog = () => dialogRef.current?.close()
  const noGapStudents = cls.noGapStudents

  return (
    <>
      <section className="report-head">
        <p className="report-kicker">
          {simulated
            ? `Class view · sample class of ${n} simulated students · ${course.title}`
            : `Your class · ${n} student${n === 1 ? '' : 's'} · ${course.title}`}
        </p>
        {focus === 'whole-class' && top && (
          <Heading className="display">
            Re-teach <em>{name(top.id)}</em> first.
          </Heading>
        )}
        {focus === 'groups' && top && <Heading className="display">No single topic for the whole class. Teach in groups.</Heading>}
        {focus === 'none' && <Heading className="display">No common gap in this class.</Heading>}
        {focus === 'whole-class' && top && (
          <p className="lede">
            It holds back {top.count} of {n} student{n === 1 ? '' : 's'}
            {top.blocks > 0 && `, and ${top.blocks} topic${top.blocks > 1 ? 's' : ''} in the course build on it`}.
            {second && ` Next is ${name(second.id)} (${howMany(second.count)}).`}
            {cls.mostMissed && descendants(course, top.id).has(cls.mostMissed) && (
              <>
                {' '}
                Counting wrong answers instead would send you to <strong>{name(cls.mostMissed)}</strong>, which builds on{' '}
                {name(top.id)}: a symptom, not the cause.
              </>
            )}
          </p>
        )}
        {focus === 'groups' && top && top.count === 1 && (
          <p className="lede">No two students share the same gap. The groups below show who needs what.</p>
        )}
        {focus === 'groups' && top && top.count !== 1 && (
          <p className="lede">
            The most common gap, {name(top.id)}, affects only {top.count} of {n} student{n === 1 ? '' : 's'}. The groups
            below show who needs what.
          </p>
        )}
        {focus === 'none' && <p className="lede">Every student looks solid on the topics tested.</p>}
      </section>

      <div className="class-grid">
        <section aria-labelledby="causes-h">
          <h2 id="causes-h" className="section-title">
            Root causes in this class
          </h2>
          <p className="section-lede">A student with two gaps is counted in both rows.</p>
          <ul className="cause-list">
            {cls.causes.map((c) => (
              <li key={c.id} className={c.id === top.id ? 'is-top' : ''}>
                <span className="cause-name">{name(c.id)}</span>
                <span className="cause-bar" aria-hidden="true">
                  <span style={{ transform: `scaleX(${c.count / maxCount})` }} />
                </span>
                <span className="cause-count mono">
                  {c.count}
                  <span className="visually-hidden">{c.count === 1 ? ' student' : ' students'}</span>
                </span>
              </li>
            ))}
            {cls.noGap > 0 && (
              <li className="is-none">
                <span className="cause-name">No gap found</span>
                <span className="cause-bar" aria-hidden="true">
                  <span style={{ transform: `scaleX(${cls.noGap / maxCount})` }} />
                </span>
                <span className="cause-count mono">{cls.noGap}</span>
              </li>
            )}
          </ul>
        </section>

        <section className="report-graph" aria-label="Class map of topics">
          <ConceptGraph
            course={course}
            mastery={cls.mastery}
            rootGapProbability={rootProb}
            caption={
              focus === 'groups'
                ? 'Percentages: average probability that a student in this class knows the topic. Circled: gaps shared by two or more students.'
                : 'Percentages: average probability that a student in this class knows the topic. Circled: the most common root cause.'
            }
          />
        </section>
      </div>

      <section className="report-groups" aria-labelledby="groups-h">
        <h2 id="groups-h" className="section-title">
          Groups
        </h2>
        <p className="group-note">What to do next, based on each student&apos;s test. Click a name to see that student&apos;s map and answers.</p>
        <p className="group-note group-note-small">A student with two gaps is listed in each group they belong to.</p>

        {teach.length > 0 && (
          <div className="group-part">
            <h3>Teach together</h3>
            <p className="group-note">These students have the same gap. Teach the topic once to the whole group.</p>
            <div className="teach-grid">
              {teach.map((c) => (
                <article key={c.id} className={`teach-card${c.id === top?.id ? ' is-top' : ''}`}>
                  {c.id === top?.id && <p className="teach-label">Start here</p>}
                  <p>
                    <strong>{name(c.id)}</strong>
                  </p>
                  <p className="teach-count">
                    {c.count === 1 ? '1 student with this gap' : `${c.count} students with this gap`}
                  </p>
                  <div className="pill-list">
                    {c.students.map((s) => (
                      <button key={s} className="pill" onClick={() => openStudent(byName.get(s)!)}>
                        {s}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {alone.length > 0 && (
          <div className="group-part">
            <h3>Help one-on-one</h3>
            <p className="group-note">Only one student has each of these gaps. A short talk or one extra exercise is enough.</p>
            <ul className="one-list">
              {alone.map((c) => (
                <li key={c.id}>
                  <button className="btn-text group-name" onClick={() => openStudent(byName.get(c.students[0])!)}>
                    {c.students[0]}
                  </button>{' '}
                  — {name(c.id)}
                </li>
              ))}
            </ul>
          </div>
        )}

        {noGapStudents.length > 0 && (
          <div className="group-part">
            <h3>On track</h3>
            <p className="group-note">The test found no gap. They can move ahead or help a classmate.</p>
            <div className="pill-list on-track-pills">
              {noGapStudents.map((s) => (
                <button key={s} className="pill" onClick={() => openStudent(byName.get(s)!)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="review students-review" aria-labelledby="students-h">
        <details open={n <= 8}>
          <summary>
            <h2 id="students-h" className="section-title">
              Students · {n}
            </h2>
            <span className="review-count">Table with every student, filters and search</span>
          </summary>
          <div className="student-tools">
            <div className="seg" role="group" aria-label="Show students with this root cause">
              <button
                type="button"
                className={`seg-btn${activeFilter === 'all' ? ' is-on' : ''}`}
                aria-pressed={activeFilter === 'all'}
                onClick={() => setFilter('all')}
              >
                All <span className="mono">{n}</span>
              </button>
              {cls.causes.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`seg-btn${activeFilter === c.id ? ' is-on' : ''}`}
                  aria-pressed={activeFilter === c.id}
                  onClick={() => setFilter(c.id)}
                >
                  {name(c.id)} <span className="mono">{c.count}</span>
                </button>
              ))}
              {noGapStudents.length > 0 && (
                <button
                  type="button"
                  className={`seg-btn${activeFilter === 'none' ? ' is-on' : ''}`}
                  aria-pressed={activeFilter === 'none'}
                  onClick={() => setFilter('none')}
                >
                  No gap <span className="mono">{noGapStudents.length}</span>
                </button>
              )}
            </div>
            {n > 8 && (
              <div className="share-field student-search">
                <label htmlFor="student-search">Find a student</label>
                <input
                  id="student-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            )}
          </div>
          {shown.length === 0 && (
            <p role="status" className="section-lede">
              {needle && !students.some((s) => fold(s.name).includes(needle)) ? (
                <>No student called &ldquo;{query.trim()}&rdquo;.</>
              ) : (
                'No students match.'
              )}
            </p>
          )}
          <ul className="student-cards" aria-label="Students, one card each">
            {shown.map((s) => (
              <li key={s.name}>
                <button className="student-card" onClick={() => openStudent(s)}>
                  <span className="student-card-name">{s.name}</span>
                  <span className="student-card-gap">
                    {s.rootGaps.length ? name(s.rootGaps[0]) : 'No gap found'}
                  </span>
                  <span className="student-card-meta mono">
                    {s.rootGaps[0] ? `${pct(s.confidence)} sure · ` : ''}
                    {s.questions} questions
                    {s.takenAt
                      ? ` · ${s.takenAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`
                      : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Students table">
            <table className="class-table">
              <thead>
                <tr>
                  <th scope="col" aria-sort={ariaSort('name')}>
                    <button type="button" className="th-sort" onClick={() => toggleSort('name')}>
                      Student
                      <span aria-hidden="true">{sortMark('name')}</span>
                    </button>
                  </th>
                  <th scope="col">Root cause</th>
                  <th scope="col">Also</th>
                  <th scope="col" className="num" aria-sort={ariaSort('confidence')}>
                    <button type="button" className="th-sort" onClick={() => toggleSort('confidence')}>
                      How sure
                      <span aria-hidden="true">{sortMark('confidence')}</span>
                    </button>
                  </th>
                  <th scope="col" className="num">
                    Questions
                  </th>
                  <th scope="col" aria-sort={ariaSort('date')}>
                    <button type="button" className="th-sort" onClick={() => toggleSort('date')}>
                      Date
                      <span aria-hidden="true">{sortMark('date')}</span>
                    </button>
                  </th>
                  {simulated && <th scope="col">Simulation check</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const hit = s.rootGaps[0] ? s.trueRootGaps.includes(s.rootGaps[0]) : s.trueRootGaps.length === 0
                  return (
                    <tr key={s.name}>
                      <th scope="row">
                        <button className="btn-text" onClick={() => openStudent(s)}>
                          {s.name}
                        </button>
                      </th>
                      <td>
                        {s.rootGaps.length ? (
                          <strong>{name(s.rootGaps[0])}</strong>
                        ) : (
                          <span className="muted">No gap found</span>
                        )}
                      </td>
                      <td>{s.rootGaps.slice(1).map(name).join(', ')}</td>
                      <td className="num mono">{s.rootGaps[0] ? pct(s.confidence) : '–'}</td>
                      <td className="num mono">{s.questions}</td>
                      <td className="mono">
                        {s.takenAt
                          ? s.takenAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
                          : '—'}
                      </td>
                      {simulated && (
                        <td className={hit ? 'check-ok' : 'check-miss'}>
                          {hit
                            ? 'Matches true gap'
                            : s.trueRootGaps.length
                              ? `Missed: true gap is ${s.trueRootGaps.map(name).join(', ')}`
                              : 'False alarm: no real gap'}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="class-note" aria-labelledby="note-h">
        <h2 id="note-h" className="section-title">
          About this view
        </h2>
        {simulated ? (
          <>
            <p>
              These students are simulated, so we know their real gaps: the diagnosis named a true root cause for{' '}
              <strong>{pct(cls.agreement)}</strong> of the students who had one. One lecture was planted as weak for part
              of the class, the way a hard week shows up in a real course.
            </p>
            <p>
              With a real class, every student takes the same five-minute diagnostic and the results land here. Teachers sign in, create a class and share its code; each student&apos;s result lands here by itself.
            </p>
            {onStart && (
              <div className="report-actions">
                <button className="btn btn-primary" onClick={() => onStart(course)}>
                  Take the {course.title} diagnostic yourself
                </button>
              </div>
            )}
          </>
        ) : (
          <p>
            These are your students' real answers. Each result holds the student's name and their answers, nothing else. There is one row per name: if a student retakes the test, the newest result is shown. Two different students with the same name will share one row, so ask them to add a surname or initial.
          </p>
        )}
      </section>

      <dialog
        ref={dialogRef}
        className="student-dialog"
        aria-labelledby="student-dialog-h"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeDialog()
        }}
      >
        {detail && (
          <div className="student-dialog-body">
            <div className="student-dialog-head">
              <h2 id="student-dialog-h" className="section-title">
                {detail.name}
              </h2>
              <button className="btn btn-quiet btn-sm" onClick={closeDialog}>
                Close
              </button>
            </div>
            <p>
              {detail.rootGaps.length
                ? `Root cause: ${detail.rootGaps.map((id) => `${name(id)} (${pct(detail.rootGapProbability[id])})`).join(', ')}`
                : 'No gap found.'}
            </p>
            {detail.takenAt && (
              <p>
                Took the test on{' '}
                {detail.takenAt.toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  timeZone: 'UTC',
                })}
              </p>
            )}
            <p>
              {detail.answers.filter((a) => a.correct).length} of {detail.answers.length} answers correct
            </p>
            <div className="student-dialog-map">
              <ConceptGraph
                course={course}
                mastery={detail.mastery}
                rootGapProbability={detail.rootGapProbability}
                caption={`Each box: how likely ${detail.name} knows the topic. Circled: ${detail.name}'s root cause.`}
              />
            </div>
            {detail.path.length > 0 && (
              <>
                <h3>Study order</h3>
                <ol>
                  {detail.path.map((id) => (
                    <li key={id}>{name(id)}</li>
                  ))}
                </ol>
              </>
            )}
            <h3>Answers</h3>
            <ol className="student-answers">
              {detail.answers.map((a) => {
                const q = qById.get(a.questionId)!
                return (
                  <li key={a.questionId}>
                    <span className={a.correct ? 'is-correct' : 'is-wrong'} aria-label={a.correct ? 'Correct' : 'Wrong'}>
                      {a.correct ? '✓' : '✕'}
                    </span>
                    <div>
                      <p>
                        <MathText text={q.prompt} />
                      </p>
                      <p className="review-concepts">{q.concepts.map(name).join(', ')}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        )}
      </dialog>
    </>
  )
}
