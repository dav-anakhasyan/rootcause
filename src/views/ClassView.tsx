import { useMemo, useState } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import { simulateClass } from '../engine/classroom'
import { descendants } from '../engine/diagnosis'
import type { Course } from '../engine/types'

const pct = (x: number) => `${Math.round(x * 100)}%`

interface Props {
  courses: { course: Course; weak: string; seed: number }[]
  onStart: (course: Course) => void
}

export function ClassView({ courses, onStart }: Props) {
  const [k, setK] = useState(0)
  const { course, weak, seed } = courses[k]
  const cls = useMemo(() => simulateClass(course, { weak, seed }), [course, weak, seed])
  const byId = new Map(course.concepts.map((c) => [c.id, c]))
  const name = (id: string) => byId.get(id)!.name
  const n = cls.students.length
  const [top, second] = cls.causes
  const maxCount = top?.count ?? 1
  const rootProb = Object.fromEntries(course.concepts.map((c) => [c.id, c.id === top?.id ? 1 : 0]))
  const rank = new Map(cls.causes.map((c, i) => [c.id, i]))
  const order = (id?: string) => (id ? rank.get(id)! : cls.causes.length)
  const students = [...cls.students].sort(
    (a, b) => order(a.rootGaps[0]) - order(b.rootGaps[0]) || b.confidence - a.confidence,
  )

  return (
    <div className="report class">
      <section className="report-head">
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
        <p className="report-kicker">
          Class view · sample class of {n} simulated students · {course.title}
        </p>
        {top && (
          <h1 className="display">
            Re-teach <em>{name(top.id)}</em> first.
          </h1>
        )}
        {top && (
          <p className="lede">
            It is the root cause for {top.count} of {n} students
            {top.blocks > 0 && `, and ${top.blocks} concept${top.blocks > 1 ? 's' : ''} in the course build on it`}.
            {second && ` Next is ${name(second.id)} (${second.count} student${second.count > 1 ? 's' : ''}).`}
            {cls.mostMissed && descendants(course, top.id).has(cls.mostMissed) && (
              <>
                {' '}
                Counting wrong answers instead would send you to <strong>{name(cls.mostMissed)}</strong>, which builds on{' '}
                {name(top.id)}: a symptom, not the cause.
              </>
            )}
          </p>
        )}
      </section>

      <div className="class-grid">
        <section aria-labelledby="causes-h">
          <h2 id="causes-h" className="section-title">
            Root causes in this class
          </h2>
          <p className="section-lede">Each student counted once, by their most likely root cause.</p>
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
            caption="Percentages: average probability that a student in this class knows the concept. Circled: the most common root cause."
          />
        </section>
      </div>

      <section className="review" aria-labelledby="students-h">
        <details>
          <summary>
            <h2 id="students-h" className="section-title">
              Students
            </h2>
            <span className="review-count">{n} diagnostics</span>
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
                  <th scope="col">Simulation check</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s, i) => {
                  const hit = s.rootGaps[0] ? s.trueRootGaps.includes(s.rootGaps[0]) : s.trueRootGaps.length === 0
                  return (
                    <tr key={i}>
                      <th scope="row">{s.name}</th>
                      <td>{s.rootGaps[0] ? name(s.rootGaps[0]) : <span className="muted">No gap found</span>}</td>
                      <td className="num mono">{s.rootGaps[0] ? pct(s.confidence) : '–'}</td>
                      <td className="num mono">{s.questions}</td>
                      <td className={hit ? 'check-ok' : 'check-miss'}>
                        {hit
                          ? 'Matches true gap'
                          : s.trueRootGaps.length
                            ? `Missed: true gap is ${s.trueRootGaps.map(name).join(', ')}`
                            : 'False alarm: no real gap'}
                      </td>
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
        <p>
          These students are simulated, so we know their real gaps: the diagnosis named a true root cause for{' '}
          <strong>{pct(cls.agreement)}</strong> of the students who had one. One lecture was planted as weak for part of
          the class, the way a hard week shows up in a real course.
        </p>
        <p>
          With a real class, every student takes the same five-minute diagnostic and the results land here. Collecting
          results needs accounts and storage, which this hackathon build does not include yet.
        </p>
        <div className="report-actions">
          <button className="btn btn-primary" onClick={() => onStart(course)}>
            Take the {course.title} diagnostic yourself
          </button>
        </div>
      </section>
    </div>
  )
}
