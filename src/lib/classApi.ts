/** Class server calls, and the class and join records this device keeps. */

export interface ClassRecord {
  code: string
  key: string
  name: string
  course: string
}

/** The class a student joined on this device. courseData is set when the class uses its own course. */
export interface JoinInfo {
  code: string
  name: string
  className: string
  course: string
  courseData?: Course
}

export interface ClassSubmission {
  name: string
  studentCode: string
  at: string
}

export interface ClassList {
  name: string
  course: string
  courseData?: Course
  createdAt: string
  submissions: ClassSubmission[]
}

import type { Course } from '../engine/types'

const CLASSES_KEY = 'rootcause:classes'
const JOIN_KEY = 'rootcause:join'

/** What the server takes: upper case, no dash or spaces. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** ABC-DEF for display. */
export function formatCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api/classes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Could not reach RootCause. Check your connection.')
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const error = (data as { error?: unknown } | null)?.error
    throw new Error(typeof error === 'string' && error ? error : 'Something went wrong. Try again.')
  }
  return data as T
}

export const createClass = (name: string, course: string) =>
  call<ClassRecord>({ action: 'create', name, course })

export const classInfo = (code: string) =>
  call<{ name: string; course: string; courseData?: Course }>({ action: 'info', code: normalizeCode(code) })

export async function submitResult(code: string, name: string, studentCode: string): Promise<void> {
  await call<{ ok: true }>({ action: 'submit', code: normalizeCode(code), name, studentCode })
}

export const listClass = (code: string, key: string) =>
  call<ClassList>({ action: 'list', code: normalizeCode(code), key })

/** Classes this teacher keeps on this device. */
export function readClasses(): ClassRecord[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(CLASSES_KEY) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function saveClasses(list: ClassRecord[]) {
  try {
    localStorage.setItem(CLASSES_KEY, JSON.stringify(list))
  } catch {
    // Storage blocked or full: the classes just will not survive a reload.
  }
}

export function clearClasses() {
  try {
    localStorage.removeItem(CLASSES_KEY)
  } catch {
    // Storage blocked: nothing stored to clear.
  }
}

/** The class this student joined, or null. */
export function readJoin(): JoinInfo | null {
  try {
    const j = JSON.parse(localStorage.getItem(JOIN_KEY) ?? 'null')
    return j && typeof j.code === 'string' && typeof j.name === 'string' && typeof j.course === 'string' ? j : null
  } catch {
    return null
  }
}

export function saveJoin(join: JoinInfo | null) {
  try {
    if (join) localStorage.setItem(JOIN_KEY, JSON.stringify(join))
    else localStorage.removeItem(JOIN_KEY)
  } catch {
    // Storage blocked or full: the join just will not survive a reload.
  }
}
