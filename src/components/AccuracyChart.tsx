import { useState } from 'react'
import './AccuracyChart.css'

export interface Series {
  key: string
  label: string
  /** Name at the line end; defaults to the label up to ':' or '('. */
  short?: string
  color: string
  dashed?: boolean
  values: number[] // 0..1, index k = after k+1 questions
}

const W = 640
const H = 320
const M = { top: 16, right: 150, bottom: 40, left: 44 }
const iw = W - M.left - M.right
const ih = H - M.top - M.bottom

export function AccuracyChart({ series, title }: { series: Series[]; title: string }) {
  const n = series[0].values.length
  const x = (k: number) => M.left + (k / (n - 1)) * iw
  const y = (v: number) => M.top + (1 - v) * ih
  const [hover, setHover] = useState<number | null>(null)

  // Direct labels at line ends, nudged apart so they never collide.
  const ends = series
    .map((s) => ({ s, y: y(s.values[n - 1]) }))
    .sort((a, b) => a.y - b.y)
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 30)

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * iw
    setHover(Math.max(0, Math.min(n - 1, Math.round((px / iw) * (n - 1)))))
  }

  return (
    <div className="ac">
      <ul className="ac-legend" aria-label="Legend">
        {series.map((s) => (
          <li key={s.key}>
            <svg width="22" height="8" aria-hidden="true">
              <line x1="1" x2="21" y1="4" y2="4" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '4 3' : undefined} strokeLinecap="round" />
            </svg>
            {s.label}
          </li>
        ))}
      </ul>
      <div className="ac-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="ac-svg">
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line x1={M.left} x2={M.left + iw} y1={y(v)} y2={y(v)} className={v === 0 ? 'ac-base' : 'ac-grid'} />
              <text x={M.left - 8} y={y(v)} className="ac-tick" textAnchor="end" dominantBaseline="middle">
                {v * 100}%
              </text>
            </g>
          ))}
          {Array.from({ length: n }, (_, k) => k)
            .filter((k) => k % 2 === 0)
            .map((k) => (
              <text key={k} x={x(k)} y={M.top + ih + 18} className="ac-tick" textAnchor="middle">
                {k + 1}
              </text>
            ))}
          <text x={M.left + iw / 2} y={H - 4} className="ac-axis" textAnchor="middle">
            Questions answered
          </text>

          {series.map((s) => (
            <path
              key={s.key}
              d={s.values.map((v, k) => `${k ? 'L' : 'M'}${x(k)},${y(v)}`).join(' ')}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={s.dashed ? '5 4' : undefined}
            />
          ))}

          {ends.map(({ s, y: ly }) => (
            <g key={s.key}>
              <circle cx={x(n - 1)} cy={y(s.values[n - 1])} r={4} fill={s.color} stroke="var(--bg)" strokeWidth={2} />
              <text x={x(n - 1) + 12} y={ly} className="ac-end" dominantBaseline="middle">
                <tspan className="ac-end-v">{Math.round(s.values[n - 1] * 100)}%</tspan>
                <tspan x={x(n - 1) + 12} dy="14" className="ac-end-l">
                  {s.short ?? s.label.split(':')[0].split('(')[0].trim()}
                </tspan>
              </text>
            </g>
          ))}

          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + ih} className="ac-cross" />
              {series.map((s) => (
                <circle key={s.key} cx={x(hover)} cy={y(s.values[hover])} r={5} fill={s.color} stroke="var(--bg)" strokeWidth={2} />
              ))}
            </g>
          )}
          <rect
            x={M.left}
            y={M.top}
            width={iw}
            height={ih}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {hover !== null && (
          <div
            className="ac-tip"
            style={{
              left: `${(x(hover) / W) * 100}%`,
              transform: hover > n / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)',
            }}
            role="status"
          >
            <p className="ac-tip-h">After {hover + 1} question{hover ? 's' : ''}</p>
            {[...series]
              .sort((a, b) => b.values[hover] - a.values[hover])
              .map((s) => (
                <p key={s.key} className="ac-tip-row">
                  <i style={{ background: s.color }} />
                  <span>{s.label}</span>
                  <b className="mono">{(s.values[hover] * 100).toFixed(1)}%</b>
                </p>
              ))}
          </div>
        )}
      </div>
      <details className="ac-table">
        <summary>Show as table</summary>
        <div className="ac-table-scroll" role="region" aria-label="Accuracy table, scroll sideways" tabIndex={0}>
          <table>
            <caption className="visually-hidden">{title}</caption>
            <thead>
              <tr>
                <th scope="col">Questions</th>
                {series.map((s) => (
                  <th key={s.key} scope="col">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: n }, (_, k) => (
                <tr key={k}>
                  <th scope="row" className="mono">
                    {k + 1}
                  </th>
                  {series.map((s) => (
                    <td key={s.key} className="mono">
                      {(s.values[k] * 100).toFixed(1)}%
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
