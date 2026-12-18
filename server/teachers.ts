import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { ClassError, createClass, listClass, NO_CLASS, normalizeCode, publicCourseId, verifyClass } from './classes.js'
import { courseFor, CUSTOM, customId } from './customCourse.js'
import type { ClassStore, SessionRecord, Submission, TeacherRecord, TeacherStore } from './classStore.js'

type Store = ClassStore & TeacherStore
type ClassSummary = { code: string; name: string; course: string; courseData?: unknown }

const USERNAME_RE = /^[A-Za-z0-9._-]+$/
const USERNAME_MSG = 'Username: 3 to 32 letters, numbers, dots, dashes or underscores.'
const PASSWORD_MSG = 'Password: at least 8 characters.'
const TAKEN = 'This username is taken. Choose another one.'
const WRONG = 'Wrong username or password.'
const WRONG_RESET = 'Wrong username or recovery code.'
const RELOG = 'Please log in again.'

const SCRYPT = { N: 16384, r: 8, p: 1 }
const DUMMY_SALT = Buffer.alloc(16)
const SESSION_MS = 30 * 24 * 60 * 60_000

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function teacherIdOf(username: string): string {
  return sha256(username.toLowerCase())
}

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))),
  )
}

function sameHash(derived: Buffer, hashHex: string): boolean {
  const expected = Buffer.from(hashHex, 'hex')
  return expected.length === derived.length && timingSafeEqual(derived, expected)
}

function cleanUsername(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : ''
  if (name.length < 3 || name.length > 32 || !USERNAME_RE.test(name)) throw new ClassError(400, USERNAME_MSG)
  return name
}

function cleanPassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) throw new ClassError(400, PASSWORD_MSG)
  return value
}

// No 0/1/I/L/O so the code is easy to read and type. 31 symbols.
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

/** A 16-character recovery code shown once, as four groups: ABCD-EFGH-JKMN-PQRS. */
function newRecoveryCode(): string {
  const bytes = randomBytes(16)
  let raw = ''
  for (const b of bytes) raw += RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]
  return raw.match(/.{4}/g)!.join('-')
}

function normalizeRecovery(value: unknown): string {
  return typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
}

/** Hashes the code without dashes and case, the same form that resetPassword compares against. */
async function recoveryFields(code: string): Promise<{ recoverySalt: string; recoveryHash: string }> {
  const salt = randomBytes(16)
  return { recoverySalt: salt.toString('base64'), recoveryHash: (await derive(normalizeRecovery(code), salt)).toString('hex') }
}

/** Optional email: empty means none. Throws when it is filled in but not an email address. */
function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null
  const email = value.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ClassError(400, 'Enter a valid email address, or leave it empty.')
  return email
}

export type SendEmail = (to: string, subject: string, text: string) => Promise<void>

function codeArg(value: unknown): string {
  return typeof value === 'string' ? normalizeCode(value) : ''
}

async function startSession(store: Store, id: string, username: string): Promise<{ token: string; username: string }> {
  const token = randomBytes(32).toString('base64url')
  const session: SessionRecord = { teacher: id, expiresAt: new Date(Date.now() + SESSION_MS).toISOString() }
  await store.createSession(sha256(token), session)
  return { token, username }
}


async function teacherFor(store: Store, token: unknown): Promise<{ id: string; rec: TeacherRecord }> {
  if (typeof token !== 'string' || token.length === 0) throw new ClassError(401, RELOG)
  const session = await store.getSession(sha256(token))
  if (!session || session.purpose === 'reset' || Date.parse(session.expiresAt) <= Date.now())
    throw new ClassError(401, RELOG)
  const rec = await store.getTeacher(session.teacher)
  if (!rec) throw new ClassError(401, RELOG)
  return { id: session.teacher, rec }
}

export async function signup(
  store: Store,
  input: { username: unknown; password: unknown; email?: unknown },
): Promise<{ token: string; username: string; recoveryCode: string }> {
  const username = cleanUsername(input.username)
  const password = cleanPassword(input.password)
  const email = cleanEmail(input.email)
  if (!email) throw new ClassError(400, 'Enter your email. It is needed to reset your password.')
  const id = teacherIdOf(username)
  const salt = randomBytes(16)
  const recoveryCode = newRecoveryCode()
  const rec: TeacherRecord = {
    username,
    salt: salt.toString('base64'),
    hash: (await derive(password, salt)).toString('hex'),
    classes: [],
    createdAt: new Date().toISOString(),
    ...(await recoveryFields(recoveryCode)),
    email,
  }
  if (!(await store.createTeacher(id, rec))) throw new ClassError(409, TAKEN)
  return { ...(await startSession(store, id, username)), recoveryCode }
}

/**
 * Sets a new password for a teacher who has the recovery code from signup or from an earlier reset.
 * Issues a new recovery code (the old one stops working) and logs the teacher in.
 */
export async function resetPassword(
  store: Store,
  input: { username: unknown; recoveryCode: unknown; password: unknown },
): Promise<{ token: string; username: string; recoveryCode: string }> {
  const name = typeof input.username === 'string' ? input.username.trim() : ''
  const code = normalizeRecovery(input.recoveryCode)
  const password = cleanPassword(input.password)
  const id = teacherIdOf(name)
  const rec = name ? await store.getTeacher(id) : null
  // Hash even when the account or its recovery code is missing, so the response time does not reveal which exists.
  const salt = rec?.recoverySalt ? Buffer.from(rec.recoverySalt, 'base64') : DUMMY_SALT
  const derived = await derive(code, salt)
  if (!rec || !rec.recoveryHash || !sameHash(derived, rec.recoveryHash)) throw new ClassError(401, WRONG_RESET)

  const newSalt = randomBytes(16)
  const newCode = newRecoveryCode()
  const updated: TeacherRecord = {
    ...rec,
    salt: newSalt.toString('base64'),
    hash: (await derive(password, newSalt)).toString('hex'),
    ...(await recoveryFields(newCode)),
  }
  await store.saveTeacher(id, updated)
  return { ...(await startSession(store, id, rec.username)), recoveryCode: newCode }
}

export async function login(
  store: Store,
  input: { username: unknown; password: unknown },
): Promise<{ token: string; username: string }> {
  const name = typeof input.username === 'string' ? input.username.trim() : ''
  const password = typeof input.password === 'string' ? input.password : ''
  const id = teacherIdOf(name)
  const rec = name ? await store.getTeacher(id) : null
  // Hash even when the user is missing, so response time does not reveal which usernames exist.
  const derived = await derive(password, rec ? Buffer.from(rec.salt, 'base64') : DUMMY_SALT)
  if (!rec || !sameHash(derived, rec.hash)) throw new ClassError(401, WRONG)
  return startSession(store, id, rec.username)
}

export async function logout(store: Store, token: unknown): Promise<{ ok: true }> {
  if (typeof token === 'string' && token.length > 0) await store.deleteSession(sha256(token))
  return { ok: true }
}

export async function me(store: Store, token: unknown): Promise<{ username: string; classes: ClassSummary[] }> {
  const { rec } = await teacherFor(store, token)
  const classes: ClassSummary[] = []
  for (const c of rec.classes) {
    const meta = await store.getMeta(c.code)
    if (!meta) continue
    if (meta.course === CUSTOM)
      classes.push({ code: c.code, name: meta.name, course: customId(c.code), courseData: courseFor(c.code, meta.courseData) })
    else classes.push({ code: c.code, name: meta.name, course: meta.course })
  }
  return { username: rec.username, classes }
}

export async function createClassFor(
  store: Store,
  token: unknown,
  input: { name: unknown; course: unknown; courseData?: unknown },
): Promise<ClassSummary> {
  const { id, rec } = await teacherFor(store, token)
  const made = await createClass(store, input)
  // ponytail: read-modify-write on the teacher file, so two classes created in the same instant can drop one. per-teacher lock if that ever happens
  await store.saveTeacher(id, { ...rec, classes: [...rec.classes, { code: made.code, key: made.key }] })
  return { code: made.code, name: made.name, course: made.course, ...(made.courseData ? { courseData: made.courseData } : {}) }
}

export async function addClassFor(
  store: Store,
  token: unknown,
  input: { code: unknown; key: unknown },
): Promise<ClassSummary> {
  const { id, rec } = await teacherFor(store, token)
  const { code, meta } = await verifyClass(store, input)
  if (!rec.classes.some((c) => c.code === code))
    await store.saveTeacher(id, { ...rec, classes: [...rec.classes, { code, key: input.key as string }] })
  return { code, name: meta.name, course: publicCourseId(code, meta) }
}

export async function listClassFor(
  store: Store,
  token: unknown,
  input: { code: unknown },
): Promise<{ name: string; course: string; createdAt: string; submissions: Submission[] }> {
  const { rec } = await teacherFor(store, token)
  const wanted = codeArg(input.code)
  if (!wanted) throw new ClassError(400, 'Choose a class to open.')
  // 404 for classes this teacher does not own, so codes of other teachers are not revealed
  const mine = rec.classes.find((c) => c.code === wanted)
  if (!mine) throw new ClassError(404, NO_CLASS)
  return listClass(store, { code: mine.code, key: mine.key })
}

export async function removeClassFor(store: Store, token: unknown, input: { code: unknown }): Promise<{ ok: true }> {
  const { id, rec } = await teacherFor(store, token)
  const code = codeArg(input.code)
  const classes = rec.classes.filter((c) => c.code !== code)
  if (classes.length !== rec.classes.length) await store.saveTeacher(id, { ...rec, classes })
  return { ok: true }
}

const RESET_MS = 30 * 60_000

/**
 * Emails a one-time reset link when the username and email match an account.
 * Always answers the same way, so it does not reveal which accounts exist.
 */
export async function requestReset(
  store: Store,
  input: { username: unknown; email: unknown; baseUrl: string },
  send: SendEmail,
): Promise<{ ok: true }> {
  const name = typeof input.username === 'string' ? input.username.trim() : ''
  const email = cleanEmail(input.email)
  const id = teacherIdOf(name)
  const rec = name && email ? await store.getTeacher(id) : null
  if (rec && rec.email === email) {
    const token = randomBytes(32).toString('base64url')
    await store.createSession(sha256(token), {
      teacher: id,
      expiresAt: new Date(Date.now() + RESET_MS).toISOString(),
      purpose: 'reset',
    })
    await send(
      email,
      'Reset your RootCause password',
      `Open this link within 30 minutes to choose a new password (it works once):\n\n${input.baseUrl}/#reset=${token}\n\nIf you did not ask for this, ignore this email.`,
    )
  }
  return { ok: true }
}

/** Sets a new password with a reset link token. The link works once. */
export async function resetWithToken(
  store: Store,
  input: { token: unknown; password: unknown },
): Promise<{ token: string; username: string; recoveryCode: string }> {
  const password = cleanPassword(input.password)
  if (typeof input.token !== 'string' || input.token.length === 0) throw new ClassError(401, 'This reset link is not valid.')
  const key = sha256(input.token)
  const link = await store.getSession(key)
  if (!link || link.purpose !== 'reset' || Date.parse(link.expiresAt) <= Date.now())
    throw new ClassError(401, 'This reset link has expired or was already used. Ask for a new one.')
  const rec = await store.getTeacher(link.teacher)
  if (!rec) throw new ClassError(401, 'This reset link is not valid.')
  await store.deleteSession(key)

  const newSalt = randomBytes(16)
  const newCode = newRecoveryCode()
  await store.saveTeacher(link.teacher, {
    ...rec,
    salt: newSalt.toString('base64'),
    hash: (await derive(password, newSalt)).toString('hex'),
    ...(await recoveryFields(newCode)),
  })
  return { ...(await startSession(store, link.teacher, rec.username)), recoveryCode: newCode }
}
