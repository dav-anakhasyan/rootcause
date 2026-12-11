/**
 * Server-side only: turns a student's notes into a draft course with Claude.
 * Used by the Vercel function (api/generate-course.ts) and by the Vite dev server.
 */
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { normalizeCourse } from '../src/engine/normalizeCourse'
import type { Course } from '../src/engine/types'

export const MAX_NOTES_CHARS = 40_000
export const MIN_NOTES_CHARS = 200

const DraftSchema = z.object({
  title: z.string().describe('Short course/topic title, e.g. "Cell biology: membranes"'),
  subtitle: z.string().describe('One short line, e.g. "From your notes · 9 concepts"'),
  concepts: z.array(
    z.object({
      id: z.string().describe('short kebab-case id, unique'),
      name: z.string().describe('2–5 words'),
      prereqs: z.array(z.string()).describe('ids of DIRECT prerequisites only, each listed earlier in the array'),
      summary: z.string().describe('2–3 sentence explanation a struggling student can learn from'),
      example: z.string().describe('one short worked example'),
    }),
  ),
  questions: z.array(
    z.object({
      concept: z.string().describe('id of the single concept this question tests'),
      prompt: z.string(),
      options: z.array(z.string()).describe('exactly 4 options'),
      answer: z.number().int().describe('0-based index of the correct option'),
      explanation: z.string().describe('1–2 sentences: why the answer is right'),
    }),
  ),
})

const SYSTEM = `You build diagnostic material for RootCause, a tool that finds the concept behind a student's mistakes.
From the student's notes, produce:

1. A prerequisite map of 6–12 concepts that the notes actually teach. Order them foundations first. For each concept list only its DIRECT prerequisites (concepts you really need to understand first), and only ones that appear earlier in the list. Avoid long chains of trivial steps and avoid isolated concepts; a good map has 2–3 foundations and branches.
2. Exactly 3 multiple-choice questions per concept, each testing that ONE concept (it may rely on its prerequisites, as real questions do). 4 options each. Distractors must be the answers a student with a specific misconception would pick, never absurd. Vary which position holds the correct answer. Questions must be answerable without seeing the notes and must have exactly one correct option — double-check every answer key.
3. For each concept, a 2–3 sentence summary and one short worked example, for the study plan.

Write mathematics as LaTeX between single dollar signs, e.g. $\\det(A) = ad - bc$. Never use $$ or \\( \\). Write everything in the language of the notes. Stay within what the notes cover; do not invent advanced material.`

export class NotesError extends Error {}

export async function generateCourse(notes: string, client = new Anthropic()): Promise<Course> {
  const text = notes.trim()
  if (text.length < MIN_NOTES_CHARS) throw new NotesError('Paste a bit more: at least a few paragraphs of notes.')
  if (text.length > MAX_NOTES_CHARS)
    throw new NotesError(
      `These notes are ${text.length.toLocaleString('en')} characters; the limit is ${MAX_NOTES_CHARS.toLocaleString('en')}. Paste one chapter or topic at a time.`,
    )

  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(DraftSchema) },
    system: SYSTEM,
    messages: [{ role: 'user', content: `<notes>\n${text}\n</notes>` }],
  })

  if (response.stop_reason === 'refusal') throw new NotesError('These notes could not be processed. Try different material.')
  if (response.stop_reason === 'max_tokens') throw new NotesError('The notes are too long to turn into one map. Try a shorter section.')
  if (!response.parsed_output) throw new Error('Model returned no structured output')
  return normalizeCourse(response.parsed_output)
}
