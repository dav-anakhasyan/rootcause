/**
 * Turns an LLM-generated draft into a Course the Bayesian engine can trust.
 * Model output is untrusted: ids may collide, prerequisites may point nowhere or form cycles,
 * answer indices may be out of range. We repair what we can and drop what we can't.
 */
import { MAX_CONCEPTS } from './model.js'
import type { Course } from './types.js'

export interface DraftCourse {
  title: string
  subtitle?: string
  concepts: { id: string; name: string; prereqs: string[]; summary: string; example: string }[]
  questions: { concept: string; prompt: string; options: string[]; answer: number; explanation: string }[]
}

export const MAX_GENERATED_CONCEPTS = 12
export const MIN_CONCEPTS = 3

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'concept'

export function normalizeCourse(draft: DraftCourse): Course {
  // 1. Unique, clean ids (keep a map from the model's id to ours).
  const idMap = new Map<string, string>()
  const used = new Set<string>()
  const concepts = draft.concepts.slice(0, MAX_GENERATED_CONCEPTS).flatMap((c) => {
    if (!c.name?.trim()) return []
    let id = slug(c.id || c.name)
    for (let k = 2; used.has(id); k++) id = `${slug(c.id || c.name)}-${k}`
    used.add(id)
    if (!idMap.has(c.id)) idMap.set(c.id, id) // first concept with a given id owns its questions
    return [{ ...c, id, name: c.name.trim() }]
  })

  // 2. Prerequisites: only known ids, no self-loops, and — to guarantee a DAG — only concepts
  //    listed earlier. The prompt asks for foundations first, so this rarely drops a real edge.
  const position = new Map(concepts.map((c, i) => [c.id, i]))
  for (const c of concepts) {
    c.prereqs = [
      ...new Set(
        (c.prereqs ?? [])
          .map((p) => idMap.get(p) ?? slug(p))
          .filter((p) => position.has(p) && position.get(p)! < position.get(c.id)!),
      ),
    ]
  }

  // 3. Questions: valid concept, 2–5 distinct non-empty options, answer index in range.
  const questions: Course['questions'] = []
  const perConcept = new Map<string, number>()
  for (const q of draft.questions) {
    const cid = idMap.get(q.concept) ?? slug(q.concept)
    if (!position.has(cid)) continue
    const options = (q.options ?? []).map((o) => String(o).trim()).slice(0, 5)
    if (options.length < 2 || new Set(options).size !== options.length || options.some((o) => !o)) continue
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= options.length) continue
    if (!q.prompt?.trim()) continue
    const n = (perConcept.get(cid) ?? 0) + 1
    if (n > 4) continue
    perConcept.set(cid, n)
    questions.push({
      id: `${cid}-q${n}`,
      concepts: [cid],
      prompt: q.prompt.trim(),
      options,
      answer: q.answer,
      explanation: q.explanation?.trim() ?? '',
    })
  }

  // 4. A concept with no questions can never be measured: drop it and splice its prerequisites
  //    into its dependents so the graph stays connected.
  const measurable = new Set(questions.map((q) => q.concepts[0]))
  const keep = concepts.filter((c) => measurable.has(c.id))
  const dropped = new Map(concepts.filter((c) => !measurable.has(c.id)).map((c) => [c.id, c.prereqs]))
  const resolve = (p: string, seen = new Set<string>()): string[] => {
    if (!dropped.has(p)) return [p]
    if (seen.has(p)) return []
    seen.add(p)
    return dropped.get(p)!.flatMap((x) => resolve(x, seen))
  }
  for (const c of keep) c.prereqs = [...new Set(c.prereqs.flatMap((p) => resolve(p)))]

  if (keep.length < MIN_CONCEPTS) {
    throw new Error(
      `Only ${keep.length} usable topic${keep.length === 1 ? '' : 's'} could be built from these notes. Try longer or more structured notes.`,
    )
  }
  if (keep.length > MAX_CONCEPTS) throw new Error('Too many topics')

  return {
    id: `custom-${slug(draft.title)}`,
    title: draft.title.trim() || 'Your notes',
    subtitle: draft.subtitle?.trim() || `From your notes · ${keep.length} ${keep.length === 1 ? 'topic' : 'topics'}`,
    concepts: keep.map(({ id, name, prereqs, summary, example }) => ({
      id,
      name,
      prereqs,
      summary: summary?.trim() ?? '',
      example: example?.trim() ?? '',
    })),
    questions,
  }
}
