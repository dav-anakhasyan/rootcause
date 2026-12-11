import type { Course } from '../engine/types'
import { topoOrder } from '../engine/model'

export interface LaidOutNode {
  id: string
  x: number
  y: number
}
export interface LaidOutEdge {
  from: string
  to: string
  a: { x: number; y: number }
  b: { x: number; y: number }
}

/**
 * Compact layered layout, foundations at the bottom.
 * Rank = longest prerequisite chain below a concept; within a rank, nodes are ordered by the
 * mean position of their prerequisites (barycenter) to reduce crossings.
 */
export function layoutGraph(course: Course, w: number, h: number, gapX = 14, gapY = 34, pad = 12) {
  const order = topoOrder(course)
  const byId = new Map(course.concepts.map((c) => [c.id, c]))
  const rank = new Map<string, number>()
  for (const id of order) {
    const ps = byId.get(id)!.prereqs
    rank.set(id, ps.length ? Math.max(...ps.map((p) => rank.get(p)!)) + 1 : 0)
  }
  const maxRank = Math.max(...rank.values())
  const ranks: string[][] = Array.from({ length: maxRank + 1 }, () => [])
  for (const id of order) ranks[rank.get(id)!].push(id)

  const pos = new Map<string, number>() // position index within rank, normalised to [0,1]
  const place = (r: number) =>
    ranks[r].forEach((id, i) => pos.set(id, ranks[r].length === 1 ? 0.5 : i / (ranks[r].length - 1)))
  place(0)
  for (let r = 1; r <= maxRank; r++) {
    const bary = (id: string) => {
      const ps = byId.get(id)!.prereqs
      return ps.reduce((s, p) => s + pos.get(p)!, 0) / ps.length
    }
    ranks[r].sort((a, b) => bary(a) - bary(b))
    place(r)
  }

  const widest = Math.max(...ranks.map((r) => r.length))
  const width = widest * w + (widest - 1) * gapX + pad * 2
  const height = (maxRank + 1) * h + maxRank * gapY + pad * 2
  const nodes = new Map<string, LaidOutNode>()
  ranks.forEach((ids, r) => {
    const rowW = ids.length * w + (ids.length - 1) * gapX
    const x0 = (width - rowW) / 2
    ids.forEach((id, i) => {
      nodes.set(id, { id, x: x0 + i * (w + gapX) + w / 2, y: pad + (maxRank - r) * (h + gapY) + h / 2 })
    })
  })

  // Spread edge endpoints along node edges so parallel edges don't stack.
  const outs = new Map<string, string[]>()
  const ins = new Map<string, string[]>()
  for (const c of course.concepts)
    for (const p of c.prereqs) {
      outs.set(p, [...(outs.get(p) ?? []), c.id])
      ins.set(c.id, [...(ins.get(c.id) ?? []), p])
    }
  const offset = (list: string[], key: string, sortX: (id: string) => number) => {
    const sorted = [...list].sort((a, b) => sortX(a) - sortX(b))
    const i = sorted.indexOf(key)
    return sorted.length === 1 ? 0 : (i / (sorted.length - 1) - 0.5) * w * 0.5
  }
  const edges: LaidOutEdge[] = []
  for (const c of course.concepts)
    for (const p of c.prereqs) {
      const from = nodes.get(p)!
      const to = nodes.get(c.id)!
      edges.push({
        from: p,
        to: c.id,
        a: { x: from.x + offset(outs.get(p)!, c.id, (id) => nodes.get(id)!.x), y: from.y - h / 2 },
        b: { x: to.x + offset(ins.get(c.id)!, p, (id) => nodes.get(id)!.x), y: to.y + h / 2 },
      })
    }
  return { nodes: [...nodes.values()], edges, width, height }
}
