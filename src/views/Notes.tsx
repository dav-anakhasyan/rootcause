import { useEffect, useRef, useState } from 'react'
import { ConceptGraph } from '../components/ConceptGraph'
import type { Course } from '../engine/types'
import { SAMPLE_NOTES } from '../courses/sampleNotes'
import { ACCEPT, formatSize, readNotesFile, type Attachment } from '../lib/readNotesFile'
import { saveCustomCourse } from '../lib/customCourse'

const MIN = 200
const MAX = 40_000
const STAGES = ['Reading your notes', 'Mapping what depends on what', 'Writing diagnostic questions', 'Checking answer keys']

type State = { kind: 'idle' } | { kind: 'loading'; stage: number } | { kind: 'error'; message: string } | { kind: 'ready'; course: Course }

/** onStart: the page's own start button. onBuilt: used when the notes sit inside another form (creating a class). */
export function Notes({ onStart, onBuilt }: { onStart?: (course: Course) => void; onBuilt?: (course: Course) => void }) {
  const [notes, setNotes] = useState(() => {
    try {
      return sessionStorage.getItem('rootcause:notes') ?? ''
    } catch {
      return ''
    }
  })
  const [undoText, setUndoText] = useState<string | null>(null)
  const [state, setState] = useState<State>({ kind: 'idle' })
  const abort = useRef<AbortController | null>(null)
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [fileNote, setFileNote] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => () => abort.current?.abort(), [])

  useEffect(() => {
    try {
      sessionStorage.setItem('rootcause:notes', notes)
    } catch {
      // Storage blocked: the draft just does not survive a reload.
    }
  }, [notes])

  useEffect(() => {
    if (state.kind !== 'loading') return
    const t = setTimeout(
      () => setState((s) => (s.kind === 'loading' ? { kind: 'loading', stage: Math.min(s.stage + 1, STAGES.length - 1) } : s)),
      9000,
    )
    return () => clearTimeout(t)
  }, [state])

  const build = async () => {
    abort.current?.abort()
    abort.current = new AbortController()
    setState({ kind: 'loading', stage: 0 })
    try {
      const res = await fetch('/api/generate-course', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ notes, file: attachment ? { mimeType: attachment.mimeType, data: attachment.data } : undefined }),
        signal: abort.current.signal,
      })
      const data = await res.json().catch(() => ({ error: 'The server sent an unreadable answer.' }))
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`)
      saveCustomCourse(data as Course)
      onBuilt?.(data as Course)
      setState({ kind: 'ready', course: data as Course })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      setState({ kind: 'error', message: (e as Error).message })
    }
  }

  const handleFile = async (file: File) => {
    setFileError(null)
    setFileNote(null)
    setState((s) => (s.kind === 'error' ? { kind: 'idle' } : s))
    try {
      const r = await readNotesFile(file)
      if (r.kind === 'text') {
        setNotes((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${r.text}` : r.text))
        setFileNote(r.label)
      } else {
        setAttachment(r.attachment)
      }
    } catch (e) {
      setFileError((e as Error).message)
    }
  }

  const len = notes.trim().length
  const tooShort = len < MIN
  const tooLong = len > MAX

  if (state.kind === 'ready') {
    const c = state.course
    const zeros = Object.fromEntries(c.concepts.map((x) => [x.id, 0]))
    const half = Object.fromEntries(c.concepts.map((x) => [x.id, 0.5]))
    return (
      <div className="notes">
        <header className="notes-head">
          <p className="report-kicker">Your map is ready</p>
          <h1 className="display">{c.title}</h1>
          <p className="lede">
            {c.concepts.length} topics and {c.questions.length} questions, built from your notes. Check that the map
            looks right, then start the diagnostic.
          </p>
        </header>
        <div className="report-graph">
          <ConceptGraph
            course={c}
            mastery={half}
            rootGapProbability={zeros}
            showVerdicts={false}
            caption="Built by Google's AI from your notes. Foundations at the bottom; arrows point to what builds on them."
          />
        </div>
        <div className="report-actions">
          {onStart && (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => onStart(c)}>
            Start the diagnostic
          </button>
          )}
          <button type="button" className="btn btn-quiet btn-lg" onClick={() => setState({ kind: 'idle' })}>
            Edit notes
          </button>
        </div>
      </div>
    )
  }

  const loading = state.kind === 'loading'
  const canBuild = !loading && !tooLong && (attachment !== null || !tooShort)
  return (
    <div className="notes">
      <header className="notes-head">
        <h1 className="display">Diagnose any subject from your own notes.</h1>
        <p className="lede">
          Paste your notes or upload a file: a PDF, lecture slides (PowerPoint), a Word document, or a photo of handwritten
          notes. Google's AI (Gemini) maps the topics and how they depend on each other, writes questions for each one, and
          RootCause runs the same diagnosis on your material.
        </p>
      </header>

      <div
        className={`notes-form${dragging ? ' is-dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const f = e.dataTransfer.files[0]
          if (f && !loading) void handleFile(f)
        }}
      >
        <div className="notes-label-row">
          <label htmlFor="notes-input" className="notes-label">
            Your notes
          </label>
          <div className="notes-tools">
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => fileInput.current?.click()} disabled={loading}>
              Upload a file
            </button>
            <button
              type="button"
              className="btn-text"
              onClick={() => {
                if (notes.trim() !== '' && notes !== SAMPLE_NOTES) setUndoText(notes)
                setNotes(SAMPLE_NOTES)
              }}
              disabled={loading}
            >
              Use sample notes (probability)
            </button>
            {undoText !== null && (
              <button
                type="button"
                className="btn-text"
                onClick={() => {
                  setNotes(undoText)
                  setUndoText(null)
                }}
                disabled={loading}
              >
                Undo
              </button>
            )}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void handleFile(f)
            }}
          />
        </div>
        {attachment && (
          <div className="notes-file">
            <span className="notes-file-name">{attachment.name}</span>
            <span className="notes-file-size mono">{formatSize(attachment.size)}</span>
            <span className="notes-file-hint">Gemini will read this file. Notes below are optional.</span>
            <button type="button" className="btn-text" onClick={() => setAttachment(null)} disabled={loading}>
              Remove
            </button>
          </div>
        )}
        {fileNote && (
          <p className="notes-file-note" role="status">
            {fileNote}. Check the text below and trim what you don't need.
          </p>
        )}
        {fileError && (
          <p className="notes-error" role="alert">
            {fileError}
          </p>
        )}
        <textarea
          id="notes-input"
          className="notes-input"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value)
            setUndoText(null)
            setState((s) => (s.kind === 'error' ? { kind: 'idle' } : s))
          }}
          placeholder="Paste at least a few paragraphs, or drop a file here: PDF, .docx, .pptx, text, or a photo of your notes."
          disabled={loading}
          rows={14}
          aria-describedby="notes-help"
        />
        <div className="notes-foot">
          <p id="notes-help" className={`notes-count mono${tooLong ? ' is-error' : ''}`}>
            {len.toLocaleString('en')} / {MAX.toLocaleString('en')} characters
            {tooShort && len > 0 && !attachment && ' · a bit more, please'}
            {tooLong && ' · trim it to one chapter'}
          </p>
          <button type="button" className="btn btn-primary btn-lg" onClick={build} disabled={!canBuild}>
            {loading ? 'Building your map…' : 'Build my diagnostic'}
          </button>
        </div>

        {loading && (
          <ol className="stages" aria-live="polite">
            {STAGES.map((s, i) => (
              <li key={s} className={i < state.stage ? 'is-done' : i === state.stage ? 'is-now' : ''}>
                {s}
              </li>
            ))}
            <li className="stages-note">This usually takes about a minute. At busy times it can take up to three.</li>
          </ol>
        )}
        {state.kind === 'error' && (
          <p className="notes-error" role="alert">
            {state.message}
          </p>
        )}
        <p className="notes-privacy">
          Your notes go to Google's AI (Gemini) to build the topic map. RootCause does not keep them. Google's free tier may use what you send to improve its products, so do not upload private files.
        </p>
      </div>
    </div>
  )
}
