import { useMemo } from 'react'
import type { Course } from '../engine/types'
import { layoutGraph } from './layout'
import './ConceptGraph.css'

export type NodeState = 'root' | 'blocked' | 'known' | 'unsure'

export function nodeState(mastery: number, rootProb: number): NodeState {
  if (rootProb >= 0.5) return 'root'
  if (mastery < 0.5) return 'blocked'
  if (mastery >= 0.8) return 'known'
  return 'unsure'
}

const STATE_LABEL: Record<NodeState, string> = {
  root: 'Root cause',
  blocked: 'Gap, blocked by a topic you need first',
  known: 'Known',
  unsure: 'Not sure yet',
}

const W = 150
const H = 64

interface Props {
  course: Course
  mastery: Record<string, number>
  rootGapProbability: Record<string, number>
  /** Concept currently being asked about. */
  focus?: string[]
  /** Hide verdicts until there is some evidence. */
  showVerdicts?: boolean
  caption?: string
}

export function ConceptGraph({ course, mastery, rootGapProbability, focus = [], showVerdicts = true, caption }: Props) {
  const layout = useMemo(() => {
    const l = layoutGraph(course, W, H)
    const byId = new Map(course.concepts.map((c) => [c.id, c]))
    return { ...l, nodes: l.nodes.map((n) => ({ c: byId.get(n.id)!, x: n.x, y: n.y })) }
  }, [course])

  const states = Object.fromEntries(
    course.concepts.map((c) => [
      c.id,
      showVerdicts ? nodeState(mastery[c.id], rootGapProbability[c.id]) : ('unsure' as NodeState),
    ]),
  ) as Record<string, NodeState>

  return (
    <figure className="cg">
      <div
        className="cg-scroll"
        tabIndex={0}
        role="region"
        aria-label="Topic map (scroll sideways to see all)"
      >
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="cg-svg"
        role="img"
        aria-label={`Prerequisite map of ${course.title}. Foundations are at the bottom.`}
      >
        <defs>
          <marker id="cg-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,0 L8,4 L0,8 z" fill="context-stroke" />
          </marker>
        </defs>
        {layout.edges.map((e) => {
          const { a, b } = e
          const midY = (a.y + b.y) / 2
          const s = states[e.from]
          const hot = (s === 'root' || s === 'blocked') && states[e.to] === 'blocked'
          return (
            <path
              key={`${e.from}-${e.to}`}
              d={`M${a.x},${a.y} C${a.x},${midY} ${b.x},${midY} ${b.x},${b.y}`}
              className={`cg-edge${hot ? ' is-hot' : ''}`}
              markerEnd="url(#cg-arrow)"
            />
          )
        })}
        {layout.nodes.map(({ c, x, y }) => {
          const st = states[c.id]
          const m = mastery[c.id]
          const isFocus = focus.includes(c.id)
          return (
            <g key={c.id} transform={`translate(${x - W / 2}, ${y - H / 2})`}>
              <foreignObject width={W} height={H}>
                <div className={`cg-node is-${st}${isFocus ? ' is-focus' : ''}`}>
                  <span className="cg-name">{c.name}</span>
                  <span className="cg-meter" aria-hidden="true">
                    <span className="cg-bar">
                      <span className="cg-fill" style={{ transform: `scaleX(${m.toFixed(3)})` }} />
                    </span>
                    <span className="cg-pct mono">{Math.round(m * 100)}%</span>
                  </span>
                </div>
              </foreignObject>
              {st === 'root' && (
                <ellipse
                  className="cg-pen"
                  cx={W / 2}
                  cy={H / 2}
                  rx={W / 2 + 9}
                  ry={H / 2 + 9}
                  transform={`rotate(-3 ${W / 2} ${H / 2})`}
                  pathLength={1}
                />
              )}
            </g>
          )
        })}
      </svg>
      </div>
      <p className="cg-swipe" aria-hidden="true">Swipe sideways to see the whole map.</p>
      <ul className="visually-hidden">
        {course.concepts.map((c) => (
          <li key={c.id}>
            {c.name}: {STATE_LABEL[states[c.id]]}, estimated mastery {Math.round(mastery[c.id] * 100)}%
          </li>
        ))}
      </ul>
      <figcaption className="cg-legend">
        {caption && <span className="cg-caption">{caption}</span>}
        <span className="cg-key">
          <i className="sw is-root" /> The gap to fix first
        </span>
        <span className="cg-key">
          <i className="sw is-blocked" /> Hard because of that gap
        </span>
        <span className="cg-key">
          <i className="sw is-known" /> You know this
        </span>
        <span className="cg-key">
          <i className="sw is-unsure" /> Not sure yet
        </span>
      </figcaption>
    </figure>
  )
}
