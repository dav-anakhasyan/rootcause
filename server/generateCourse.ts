/**
 * Server-side only: turns a student's notes into a draft course with Gemini.
 * Used by the Vercel function (api/generate-course.ts) and by the Vite dev server.
 */
import { ApiError, createPartFromBase64, createPartFromText, GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { normalizeCourse } from '../src/engine/normalizeCourse.js'
import type { Course } from '../src/engine/types.js'

export const MAX_NOTES_CHARS = 40_000
export const MIN_NOTES_CHARS = 200
export const ALLOWED_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
export const MAX_FILE_BYTES = 3_000_000
export type NotesFile = { mimeType: string; data: string }

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash'
// Used when the main model is overloaded, over quota or too slow, so a build still finishes.
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.5-flash'
// How long the main model gets before the fallback takes over (the route allows 300 s in all).
const PRIMARY_BUDGET_MS = 75_000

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

// Gemini's responseJsonSchema accepts the plain JSON Schema zod emits, minus the $schema marker.
const responseJsonSchema = z.toJSONSchema(DraftSchema) as Record<string, unknown>
delete responseJsonSchema.$schema

const SYSTEM = `You build diagnostic material for RootCause, a tool that finds the concept behind a student's mistakes.
The notes may arrive as text, as an attached document (a PDF, possibly exported slides) or as a photo of handwritten notes; read all of it, including formulas and diagrams.
From the student's notes, produce:

1. A prerequisite map of 6–12 concepts that the notes actually teach. Order them foundations first. For each concept list only its DIRECT prerequisites (concepts you really need to understand first), and only ones that appear earlier in the list. Avoid long chains of trivial steps and avoid isolated concepts; a good map has 2–3 foundations and branches.
2. Exactly 3 multiple-choice questions per concept, each testing that ONE concept (it may rely on its prerequisites, as real questions do). 4 options each. Distractors must be the answers a student with a specific misconception would pick, never absurd. Vary which position holds the correct answer. Questions must be answerable without seeing the notes and must have exactly one correct option — double-check every answer key.
3. For each concept, a 2–3 sentence summary and one short worked example, for the study plan.

Write mathematics as LaTeX between single dollar signs, e.g. $\\det(A) = ad - bc$. Never use $$ or \\( \\). Write everything in the language of the notes. Stay within what the notes cover; do not invent advanced material.`

export class NotesError extends Error {}

/**
 * Retries only a temporary Gemini overload (503) or internal error (500), with a short
 * pause between tries. Other errors, including quota (429) and bad keys, are thrown at once.
 */
export async function withRetry<T>(fn: () => Promise<T>, delaysMs: number[] = [2000, 4000]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (err) {
      const transient = err instanceof ApiError && (err.status === 503 || err.status === 500)
      if (!transient || attempt >= delaysMs.length) throw err
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]))
    }
  }
}

/** Overload, quota, server errors and timeouts move the build to the fallback model; bad input does not. */
export function shouldFallBack(err: unknown): boolean {
  if (err instanceof ApiError) return [429, 500, 502, 503, 504].includes(err.status)
  return err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError' || /abort|timed? ?out/i.test(err.message))
}

export async function generateCourse(notes: string, ai: GoogleGenAI, file?: NotesFile): Promise<Course> {
  const text = notes.trim()
  if (!file && text.length < MIN_NOTES_CHARS) throw new NotesError('Paste a bit more: at least a few paragraphs of notes.')
  if (text.length > MAX_NOTES_CHARS)
    throw new NotesError(
      `These notes are ${text.length.toLocaleString('en')} characters; the limit is ${MAX_NOTES_CHARS.toLocaleString('en')}. Paste one chapter or topic at a time.`,
    )

  const contents = file
    ? [
        createPartFromBase64(file.data, file.mimeType),
        createPartFromText(text ? `Extra notes from the student:\n<notes>\n${text}\n</notes>` : 'The notes are in the attached file.'),
      ]
    : `<notes>\n${text}\n</notes>`

  const request = (model: string, abortSignal?: AbortSignal) =>
    ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: SYSTEM,
        responseMimeType: 'application/json',
        responseJsonSchema,
        maxOutputTokens: 16000,
        abortSignal,
      },
    })

  let response: Awaited<ReturnType<typeof request>>
  try {
    response = await withRetry(() => request(MODEL, AbortSignal.timeout(PRIMARY_BUDGET_MS)), [2000])
  } catch (err) {
    if (!shouldFallBack(err) || FALLBACK_MODEL === MODEL) throw err
    response = await withRetry(() => request(FALLBACK_MODEL))
  }

  const finish: string | undefined = response.candidates?.[0]?.finishReason
  if (finish === 'MAX_TOKENS') throw new NotesError('The notes are too long to turn into one map. Try a shorter section.')
  if (finish === 'SAFETY' || response.promptFeedback?.blockReason)
    throw new NotesError('These notes could not be processed. Try different material.')

  const raw = response.text
  if (!raw) throw new Error('Model returned no output')

  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (err) {
    if (err instanceof SyntaxError) throw new NotesError('The note reader returned something unreadable. Try again.')
    throw err
  }
  const parsed = DraftSchema.safeParse(json)
  if (!parsed.success) throw new NotesError('The note reader returned something unreadable. Try again.')
  return normalizeCourse(parsed.data)
}
