import { useMemo, useRef, useState } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { classFromResults, simulateClass, type ClassSummary, type StudentResult } from '../engine/classroom'
import { descendants } from '../engine/diagnosis'
import { decodeStudentCode } from '../engine/studentCode'
import type { Course } from '../engine/types'

const pct = (x: number) => `${Math.round(x * 100)}%`
const CLASS_KEY = 'rootcause:class'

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
}

export function ClassView({ courses, onStart }: Props) {
  const [mode, setMode] = useState<'sample' | 'mine'>(() => (readCodes().trim() ? 'mine' : 'sample'))

  return (
    <div className="report class">
      <div className="class-mode">
        <div className="seg" role="tablist" aria-label="Class">
          {(['sample', 'mine'] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              className={`seg-btn${mode === m ? ' is-on' : ''}`}
              onClick={() => setMode(m)}
            >
              {m === 'sample' ? 'Sample class' : 'My class'}
            </button>
          ))}
        </div>
      </div>
      {mode === 'sample' ? (
        <SampleClass courses={courses} onStart={onStart} />
      ) : (
        <MyClass courses={courses.map((c) => c.course)} />
      )}
    </div>
  )
}

function SampleClass({ courses, onStart }: Props) {
  const [k, setK] = useState(0)
  const { course, weak, seed } = courses[k]
  const cls = useMemo(() => simulateClass(course, { weak, seed }), [course, weak, seed])

  return (
    <>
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
      <ClassSummaryView course={course} cls={cls} simulated onStart={onStart} />
    </>
  )
}

/** Parses the pasted codes: one per line, blank lines ignored, bad lines reported with their line number. */
function parseCodes(text: string, courses: Course[]) {
  const errors: string[] = []
  const decoded: ReturnType<typeof decodeStudentCode>[] = []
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
      decoded.push(decodeStudentCode(line, courses))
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
    return { name: k ? `${d.name} (${k + 1})` : d.name, answers: d.answers }
  })
  return { course, results, errors, ignored: decoded.length - valid.length, ignoredTitle }
}

function MyClass({ courses }: { courses: Course[] }) {
  const [text, setText] = useState(readCodes)
  const [shown, setShown] = useState(readCodes)
  const parsed = useMemo(() => parseCodes(shown, courses), [shown, courses])
  const cls = useMemo(() => (parsed.course ? classFromResults(parsed.course, parsed.results) : null), [parsed])

  return (
    <>
      <label htmlFor="class-codes" className="class-label">
        Paste your students' codes, one per line
      </label>
      <textarea
        id="class-codes"
        className="class-codes"
        rows={6}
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
      {cls && parsed.course ? (
        <ClassSummaryView course={parsed.course} cls={cls} simulated={false} />
      ) : (
        <p className="section-lede">
          Ask each student to finish the diagnostic and press “Copy code for my teacher” at the end of their report. Then
          paste the codes here.
        </p>
      )}
    </>
  )
}

/** The class summary, shared by the sample class (simulated) and a real class from pasted codes. */
function ClassSummaryView({
  course,
  cls,
  simulated,
  onStart,
}: {
  course: Course
  cls: ClassSummary
  simulated: boolean
  onStart?: (course: Course) => void
}) {
  const byId = new Map(course.concepts.map((c) => [c.id, c]))
  const byName = new Map(cls.students.map((s) => [s.name, s]))
  const name = (id: string) => byId.get(id)!.name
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
  const order = (id?: string) => (id ? rank.get(id)! : cls.causes.length)
  const students = [...cls.students].sort(
    (a, b) => order(a.rootGaps[0]) - order(b.rootGaps[0]) || b.confidence - a.confidence,
  )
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
          <h1 className="display">
            Re-teach <em>{name(top.id)}</em> first.
          </h1>
        )}
        {focus === 'groups' && top && <h1 className="display">No single topic for the whole class. Teach in groups.</h1>}
        {focus === 'none' && <h1 className="display">No common gap in this class.</h1>}
        {focus === 'whole-class' && top && (
          <p className="lede">
            It holds back {top.count} of {n} student{n === 1 ? '' : 's'}
            {top.blocks > 0 && `, and ${top.blocks} concept${top.blocks > 1 ? 's' : ''} in the course build on it`}.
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
        {focus === 'none' && <p className="lede">Every student looks solid on the concepts tested.</p>}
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
                  <span className="visually-hidden"> students</span>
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

        <section className="report-graph" aria-label="Class prerequisite map">
          <ConceptGraph
            course={course}
            mastery={cls.mastery}
            rootGapProbability={rootProb}
            caption={
              focus === 'groups'
                ? 'Percentages: average probability that a student in this class knows the concept. Circled: gaps shared by two or more students.'
                : 'Percentages: average probability that a student in this class knows the concept. Circled: the most common root cause.'
            }
          />
        </section>
      </div>

      <section className="report-groups" aria-labelledby="groups-h">
        <h2 id="groups-h" className="section-title">
          Groups
        </h2>
        <p className="section-lede">Who to work with on each topic. Students are listed in each group they belong to.</p>
        {cls.causes.map((c) => (
          <div className="group" key={c.id}>
            <h3>
              {name(c.id)} · {howMany(c.count)}
            </h3>
            <p>
              {c.students.map((s, i) => (
                <span key={s}>
                  {i > 0 && ', '}
                  <button className="btn-text group-name" onClick={() => openStudent(byName.get(s)!)}>
                    {s}
                  </button>
                </span>
              ))}
            </p>
          </div>
        ))}
        {noGapStudents.length > 0 && (
          <div className="group">
            <h3>No gap found · {noGapStudents.length}</h3>
            <p>
              {noGapStudents.map((s, i) => (
                <span key={s}>
                  {i > 0 && ', '}
                  <button className="btn-text group-name" onClick={() => openStudent(byName.get(s)!)}>
                    {s}
                  </button>
                </span>
              ))}
            </p>
          </div>
        )}
      </section>

      <section className="review" aria-labelledby="students-h">
        <details>
          <summary>
            <h2 id="students-h" className="section-title">
              Students
            </h2>
            <span className="review-count">
              {n} diagnostic{n === 1 ? '' : 's'}
            </span>
          </summary>
          <div className="table-wrap">
            <table className="class-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Root cause</th>
                  <th scope="col" className="num">
                    Confidence
                  </th>
                  <th scope="col" className="num">
                    Questions
                  </th>
                  {simulated && <th scope="col">Simulation check</th>}
                </tr>
              </thead>
              <tbody>
                {students.map((s, i) => {
                  const hit = s.rootGaps[0] ? s.trueRootGaps.includes(s.rootGaps[0]) : s.trueRootGaps.length === 0
                  return (
                    <tr key={i}>
                      <th scope="row">
                        <button className="btn-text" onClick={() => openStudent(s)}>
                          {s.name}
                        </button>
                      </th>
                      <td>
                        {s.rootGaps.length ? (
                          <>
                            <strong>{name(s.rootGaps[0])}</strong>
                            {s.rootGaps.slice(1).map((id) => `, ${name(id)}`)}
                          </>
                        ) : (
                          <span className="muted">No gap found</span>
                        )}
                      </td>
                      <td className="num mono">{s.rootGaps[0] ? pct(s.confidence) : '–'}</td>
                      <td className="num mono">{s.questions}</td>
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
              With a real class, every student takes the same five-minute diagnostic and the results land here. Collecting
              results needs accounts and storage, which this hackathon build does not include yet.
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
            These are your students' real answers. Each code holds the student's name and their answers, nothing else, and
            it never leaves this browser.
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
          </div>
        )}
      </dialog>
    </>
  )
}
