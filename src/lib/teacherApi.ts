/** Teacher accounts: server calls, and the login this device keeps. */
import { normalizeCode, readClasses, clearClasses, saveClasses, type ClassRecord, type ClassSubmission } from './classApi'
import type { Course } from '../engine/types'

export interface Teacher {
  token: string
  username: string
  /** Only in the response to signup and to a password reset; shown once and never stored. */
  recoveryCode?: string
}

export interface TeacherClass {
  code: string
  name: string
  course: string
  /** Set when the class uses its own course (built from notes). */
  courseData?: Course
}

export interface ClassDetail {
  name: string
  course: string
  createdAt: string
  submissions: ClassSubmission[]
}

/** A failed server call. status is the HTTP status (0 when the server could not be reached). */
export class TeacherError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'TeacherError'
    this.status = status
  }
}

/** True when the teacher is no longer logged in (token missing or expired). */
export const isExpired = (e: unknown) => e instanceof TeacherError && e.status === 401

const TEACHER_KEY = 'rootcause:teacher'
const PENDING_KEY = 'rootcause:pendingTeach'

export function readTeacher(): Teacher | null {
  try {
    const t = JSON.parse(localStorage.getItem(TEACHER_KEY) ?? 'null') as Partial<Teacher> | null
    return t && typeof t.token === 'string' && typeof t.username === 'string' ? { token: t.token, username: t.username } : null
  } catch {
    return null
  }
}

export function saveTeacher(t: Teacher) {
  try {
    localStorage.setItem(TEACHER_KEY, JSON.stringify(t))
  } catch {
    // Storage blocked or full: the login just will not survive a reload.
  }
}

export function clearTeacher() {
  try {
    localStorage.removeItem(TEACHER_KEY)
  } catch {
    // Storage blocked: nothing stored to clear.
  }
}

export interface TeachLink {
  code: string
  key: string
}

/** Teacher links opened while logged out: kept for the next login (this tab only). */
export function savePendingTeach(links: TeachLink[]) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(links))
  } catch {
    // Storage blocked: the links have to be opened again after logging in.
  }
}

/** Returns the pending teacher links and forgets them (empty if none). */
export function takePendingTeach(): TeachLink[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? '[]') as unknown
    sessionStorage.removeItem(PENDING_KEY)
    if (!Array.isArray(list)) return []
    return list.filter((l): l is TeachLink => typeof l?.code === 'string' && typeof l?.key === 'string')
  } catch {
    return []
  }
}

const AUTH_ACTIONS = ['login', 'signup', 'reset-password', 'reset-with-token', 'request-reset']

async function call<T>(body: Record<string, unknown>): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api/teacher', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new TeacherError('Could not reach RootCause. Check your connection.', 0)
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !AUTH_ACTIONS.includes(String(body.action))) {
      clearTeacher()
      throw new TeacherError('Please log in again.', 401)
    }
    const error = (data as { error?: unknown } | null)?.error
    throw new TeacherError(typeof error === 'string' && error ? error : 'Something went wrong. Try again.', res.status)
  }
  return data as T
}

export const signup = (username: string, password: string, email?: string) =>
  call<Teacher>({ action: 'signup', username, password, ...(email ? { email } : {}) })

/** Emails a reset link. Always the same answer, so it does not show whether the account exists. */
export const requestReset = (username: string, email: string) =>
  call<{ ok: true }>({ action: 'request-reset', username, email })

/** Sets a new password from the link in the email. */
export const resetWithToken = (token: string, password: string) =>
  call<Teacher>({ action: 'reset-with-token', token, password })

export const login = (username: string, password: string) => call<Teacher>({ action: 'login', username, password })

/** Sets a new password with the recovery code from signup or from the last reset. */
export const resetPassword = (username: string, recoveryCode: string, password: string) =>
  call<Teacher>({ action: 'reset-password', username, recoveryCode, password })

/** Ends the session on the server and on this device, even if the server call fails. */
export async function logout(token: string) {
  try {
    await call<{ ok: true }>({ action: 'logout', token })
  } catch {
    // Logged out here either way.
  }
  clearTeacher()
}

export const getAccount = (token: string) => call<{ username: string; classes: TeacherClass[] }>({ action: 'me', token })

export const createClass = (token: string, name: string, course: string, courseData?: Course) =>
  call<TeacherClass>({ action: 'create-class', token, name, course, ...(courseData ? { courseData } : {}) })

export const addClass = (token: string, code: string, key: string) =>
  call<TeacherClass>({ action: 'add-class', token, code: normalizeCode(code), key })

export const listClass = (token: string, code: string) =>
  call<ClassDetail>({ action: 'list-class', token, code: normalizeCode(code) })

export const removeClass = (token: string, code: string) =>
  call<{ ok: true }>({ action: 'remove-class', token, code: normalizeCode(code) })

/**
 * Adds the classes this device kept before accounts existed, then forgets them.
 * Classes that fail stay on this device. Returns how many failed.
 */
export async function moveDeviceClasses(token: string): Promise<number> {
  const old: ClassRecord[] = readClasses()
  if (old.length === 0) return 0
  const failed: ClassRecord[] = []
  for (const c of old) {
    try {
      await addClass(token, c.code, c.key)
    } catch {
      failed.push(c)
    }
  }
  if (failed.length) saveClasses(failed)
  else clearClasses()
  return failed.length
}
