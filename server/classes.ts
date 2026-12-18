import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { ClassMeta, ClassStore, Submission } from './classStore.js'
import { courseFor, CUSTOM, customId, parseCustomCourse } from './customCourse.js'

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const CODE_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/
const STUDENT_CODE_RE = /^RC1-[A-Za-z0-9_-]{4,4000}$/
const COURSES = ['linear-algebra', 'algebra'] as const

const NO_CLASS = 'No class with this code. Check it with your teacher.'
const NAME_CLASS = 'Give the class a name, up to 40 characters.'
const NAME_STUDENT = 'Your name should be 1 to 40 characters.'
const BAD_RESULT = 'This result could not be read.'
const BAD_KEY = 'This teacher link is not valid.'

export { NO_CLASS }

export class ClassError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ClassError'
    this.status = status
  }
}

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '')
}

/** Normalized code, or null when it cannot be a class code. */
function codeOf(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const code = normalizeCode(input)
  return CODE_RE.test(code) ? code : null
}

function randomCode(): string {
  let out = ''
  while (out.length < 6) {
    const b = crypto.getRandomValues(new Uint8Array(1))[0]
    // 248 = 31 * 8, so b % 31 is unbiased
    if (b < 248) out += ALPHABET[b % 31]
  }
  return out
}

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}

function keyMatches(key: unknown, keyHash: string): boolean {
  if (typeof key !== 'string' || key.length === 0) return false
  const a = Buffer.from(hashKey(key), 'hex')
  const b = Buffer.from(keyHash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

function cleanName(value: unknown, message: string): string {
  if (typeof value !== 'string') throw new ClassError(400, message)
  const name = value.replace(/\p{Cc}/gu, '').trim()
  const length = [...name].length
  if (length < 1 || length > 40) throw new ClassError(400, message)
  return name
}

export async function createClass(
  store: ClassStore,
  input: { name: unknown; course: unknown; courseData?: unknown },
): Promise<{ code: string; key: string; name: string; course: string; courseData?: unknown }> {
  const name = cleanName(input.name, NAME_CLASS)
  const builtIn = COURSES.find((c) => c === input.course)
  const custom = input.course === CUSTOM
  if (!builtIn && !custom) throw new ClassError(400, 'Choose a course from the list.')
  let courseData: unknown
  if (custom) {
    try {
      courseData = parseCustomCourse(input.courseData)
    } catch (err) {
      throw new ClassError(400, err instanceof Error ? err.message : 'This course could not be saved.')
    }
  }
  const course = builtIn ?? CUSTOM

  const key = randomBytes(32).toString('base64url')
  const meta: ClassMeta = { name, course, keyHash: hashKey(key), createdAt: new Date().toISOString(), ...(custom ? { courseData } : {}) }
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode()
    if (await store.createMeta(code, meta))
      return custom
        ? { code, key, name, course: customId(code), courseData: courseFor(code, courseData) }
        : { code, key, name, course }
  }
  throw new Error('Could not find a free class code after 5 tries')
}

export async function classInfo(
  store: ClassStore,
  input: unknown,
): Promise<{ name: string; course: string; courseData?: unknown } | null> {
  const code = codeOf(input)
  if (!code) return null
  const meta = await store.getMeta(code)
  if (!meta) return null
  if (meta.course === CUSTOM) return { name: meta.name, course: customId(code), courseData: courseFor(code, meta.courseData) }
  return { name: meta.name, course: meta.course }
}

export async function submit(
  store: ClassStore,
  input: { code: unknown; name: unknown; studentCode: unknown },
): Promise<{ ok: true }> {
  const code = codeOf(input.code)
  const meta = code ? await store.getMeta(code) : null
  if (!code || !meta) throw new ClassError(404, NO_CLASS)
  const name = cleanName(input.name, NAME_STUDENT)
  if (typeof input.studentCode !== 'string' || !STUDENT_CODE_RE.test(input.studentCode))
    throw new ClassError(400, BAD_RESULT)

  const sub: Submission = { name, studentCode: input.studentCode, at: new Date().toISOString() }
  await store.addSubmission(code, sub)
  return { ok: true }
}

/** Checks a class code and its teacher key. Returns the normalized code and the class meta. */
export async function verifyClass(
  store: ClassStore,
  input: { code: unknown; key: unknown },
): Promise<{ code: string; meta: ClassMeta }> {
  const code = codeOf(input.code)
  const meta = code ? await store.getMeta(code) : null
  if (!code || !meta) throw new ClassError(404, NO_CLASS)
  if (!keyMatches(input.key, meta.keyHash)) throw new ClassError(403, BAD_KEY)
  return { code, meta }
}

export async function listClass(
  store: ClassStore,
  input: { code: unknown; key: unknown },
): Promise<{ name: string; course: string; courseData?: unknown; createdAt: string; submissions: Submission[] }> {
  const { code, meta } = await verifyClass(store, input)

  // store returns newest first
  const submissions = await store.listSubmissions(code)
  if (meta.course === CUSTOM)
    return { name: meta.name, course: customId(code), courseData: courseFor(code, meta.courseData), createdAt: meta.createdAt, submissions }
  return { name: meta.name, course: meta.course, createdAt: meta.createdAt, submissions }
}

/** The course id a class shows to clients: the built-in id, or the class's own id for a custom course. */
export function publicCourseId(code: string, meta: ClassMeta): string {
  return meta.course === CUSTOM ? customId(code) : meta.course
}
