import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { ClassError, createClass, listClass, NO_CLASS, normalizeCode, verifyClass } from './classes.js'
import type { ClassStore, SessionRecord, Submission, TeacherRecord, TeacherStore } from './classStore.js'

type Store = ClassStore & TeacherStore
type ClassSummary = { code: string; name: string; course: string }

const USERNAME_RE = /^[A-Za-z0-9._-]+$/
const USERNAME_MSG = 'Username: 3 to 32 letters, numbers, dots, dashes or underscores.'
const PASSWORD_MSG = 'Password: at least 8 characters.'
const TAKEN = 'This username is taken. Choose another one.'
const WRONG = 'Wrong username or password.'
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
  if (!session || Date.parse(session.expiresAt) <= Date.now()) throw new ClassError(401, RELOG)
  const rec = await store.getTeacher(session.teacher)
  if (!rec) throw new ClassError(401, RELOG)
  return { id: session.teacher, rec }
}

export async function signup(
  store: Store,
  input: { username: unknown; password: unknown },
): Promise<{ token: string; username: string }> {
  const username = cleanUsername(input.username)
  const password = cleanPassword(input.password)
  const id = teacherIdOf(username)
  const salt = randomBytes(16)
  const rec: TeacherRecord = {
    username,
    salt: salt.toString('base64'),
    hash: (await derive(password, salt)).toString('hex'),
    classes: [],
    createdAt: new Date().toISOString(),
  }
  if (!(await store.createTeacher(id, rec))) throw new ClassError(409, TAKEN)
  return startSession(store, id, username)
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
    if (meta) classes.push({ code: c.code, name: meta.name, course: meta.course })
  }
  return { username: rec.username, classes }
}

export async function createClassFor(
  store: Store,
  token: unknown,
  input: { name: unknown; course: unknown },
): Promise<ClassSummary> {
  const { id, rec } = await teacherFor(store, token)
  const made = await createClass(store, input)
  // ponytail: read-modify-write on the teacher file, so two classes created in the same instant can drop one. per-teacher lock if that ever happens
  await store.saveTeacher(id, { ...rec, classes: [...rec.classes, { code: made.code, key: made.key }] })
  return { code: made.code, name: made.name, course: made.course }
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
  return { code, name: meta.name, course: meta.course }
}

export async function listClassFor(
  store: Store,
  token: unknown,
  input: { code: unknown },
): Promise<{ name: string; course: string; createdAt: string; submissions: Submission[] }> {
  const { rec } = await teacherFor(store, token)
  // 404 for classes this teacher does not own, so codes of other teachers are not revealed
  const mine = rec.classes.find((c) => c.code === codeArg(input.code))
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
