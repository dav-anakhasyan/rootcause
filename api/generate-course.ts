import Anthropic from '@anthropic-ai/sdk'
import { generateCourse, NotesError } from '../server/generateCourse.js'

export const config = { maxDuration: 300 }

/** POST { notes: string } -> Course JSON */
export async function POST(request: Request): Promise<Response> {
  let notes: unknown
  try {
    notes = (await request.json())?.notes
  } catch {
    return Response.json({ error: 'Expected JSON body { notes }' }, { status: 400 })
  }
  if (typeof notes !== 'string') return Response.json({ error: 'Missing "notes"' }, { status: 400 })
  // Only an explicit app key is used — never ambient credentials of whoever runs the server.
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return Response.json({ error: 'The note reader is not configured yet. Try the demo course.' }, { status: 503 })

  try {
    return Response.json(await generateCourse(notes, new Anthropic({ apiKey, authToken: null })))
  } catch (err) {
    if (err instanceof NotesError) return Response.json({ error: err.message }, { status: 422 })
    if (err instanceof Anthropic.RateLimitError)
      return Response.json({ error: 'Too many people are building maps right now. Try again in a minute.' }, { status: 429 })
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('Anthropic auth failed: check ANTHROPIC_API_KEY')
      return Response.json({ error: 'The note reader is not configured yet. Try the demo course.' }, { status: 503 })
    }
    if (err instanceof Anthropic.APIError) {
      console.error('Anthropic API error', err.status, err.message)
      return Response.json({ error: 'The note reader is unavailable right now. Try again shortly.' }, { status: 502 })
    }
    console.error(err)
    return Response.json({ error: 'Something went wrong while building your map.' }, { status: 500 })
  }
}
