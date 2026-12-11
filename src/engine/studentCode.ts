import type { Course } from './types'

/** A short code a student copies at the end of their report: their name and answers, nothing else. */
const PREFIX = 'RC1-'
const FIND = /RC1-[A-Za-z0-9_-]+/

interface Payload {
  c: string
  n: string
  a: string
  /** Days since 1970-01-01 when the test was taken. Missing in codes made before dates were added. */
  t?: number
}

export interface CodeAnswer {
  questionId: string
  correct: boolean
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToText(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)))
}

export function encodeStudentCode(
  course: Course,
  name: string,
  answers: CodeAnswer[],
  takenAt: Date = new Date(),
): string {
  const index = new Map(course.questions.map((q, i) => [q.id, i]))
  const a = answers
    .map((ans) => {
      const i = index.get(ans.questionId)
      if (i === undefined) throw new Error(`Unknown question "${ans.questionId}"`)
      return i.toString(36).padStart(2, '0') + (ans.correct ? '1' : '0')
    })
    .join('')
  const payload: Payload = { c: course.id, n: name.trim().slice(0, 40), a, t: Math.floor(takenAt.getTime() / 86400000) }
  return PREFIX + bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
}

export function decodeStudentCode(
  code: string,
  courses: Course[],
): { course: Course; name: string; answers: CodeAnswer[]; takenAt?: Date } {
  const found = FIND.exec(code)
  if (!found) throw new Error('Not a RootCause code')
  const damaged = () => new Error('This code is damaged')

  let payload: Payload
  try {
    payload = JSON.parse(base64UrlToText(found[0].slice(PREFIX.length)))
  } catch {
    throw damaged()
  }
  if (typeof payload?.c !== 'string' || typeof payload.n !== 'string' || typeof payload.a !== 'string') throw damaged()

  const course = courses.find((c) => c.id === payload.c)
  if (!course) throw new Error("This code is for a course this page doesn't have")
  if (payload.a.length === 0 || payload.a.length % 3 !== 0) throw damaged()

  const seen = new Set<string>()
  const answers: CodeAnswer[] = []
  for (let i = 0; i < payload.a.length; i += 3) {
    const q = course.questions[parseInt(payload.a.slice(i, i + 2), 36)]
    const flag = payload.a[i + 2]
    if (!q || (flag !== '0' && flag !== '1')) throw damaged()
    if (!seen.has(q.id)) {
      seen.add(q.id)
      answers.push({ questionId: q.id, correct: flag === '1' })
    }
  }
  const takenAt =
    typeof payload.t === 'number' && Number.isFinite(payload.t) && payload.t >= 0
      ? new Date(payload.t * 86400000)
      : undefined
  return { course, name: payload.n, answers, takenAt }
}
