import { z } from 'zod'
import type { Course } from '../src/engine/types.js'

/** A class can use its teacher's own course (built from notes). The course is stored with the class. */
export const CUSTOM = 'custom'
const MAX_COURSE_CHARS = 200_000

const ConceptSchema = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(120),
  prereqs: z.array(z.string().max(60)).max(20),
  summary: z.string().max(2000),
  example: z.string().max(2000),
})

const QuestionSchema = z.object({
  id: z.string().max(60),
  concepts: z.array(z.string().max(60)).min(1).max(16),
  prompt: z.string().min(1).max(2000),
  options: z.array(z.string().max(500)).length(4),
  answer: z.number().int().min(0).max(3),
  explanation: z.string().max(2000),
})

const CourseSchema = z
  .object({
    id: z.string().max(80),
    title: z.string().min(1).max(120),
    subtitle: z.string().max(200),
    concepts: z.array(ConceptSchema).min(2).max(16),
    questions: z.array(QuestionSchema).min(1).max(150),
  })
  .superRefine((c, ctx) => {
    const ids = new Set(c.concepts.map((x) => x.id))
    if (ids.size !== c.concepts.length) ctx.addIssue({ code: 'custom', message: 'Concept ids must be unique.' })
    for (const x of c.concepts)
      for (const p of x.prereqs) if (!ids.has(p)) ctx.addIssue({ code: 'custom', message: `Unknown prerequisite ${p}.` })
    for (const q of c.questions)
      for (const k of q.concepts) if (!ids.has(k)) ctx.addIssue({ code: 'custom', message: `Unknown concept ${k}.` })
  })

/** The course id students and results use for a class with its own course. */
export function customId(code: string): string {
  return `custom-${code.toLowerCase()}`
}

/** Checks a course sent with a class. Throws with a readable message when it is not usable. */
export function parseCustomCourse(input: unknown): Course {
  let size = 0
  try {
    size = JSON.stringify(input)?.length ?? 0
  } catch {
    size = Infinity
  }
  if (size > MAX_COURSE_CHARS) throw new Error('This course is too large to save with a class.')
  const parsed = CourseSchema.safeParse(input)
  if (!parsed.success) throw new Error('This course could not be saved. Build it again from your notes.')
  return parsed.data as Course
}

/** The course as students and the teacher see it: its id is the class's own id. */
export function courseFor(code: string, stored: unknown): Course {
  return { ...(stored as Course), id: customId(code) }
}
