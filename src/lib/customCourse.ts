import type { Course } from '../engine/types'

/** The course the teacher last built from their notes, kept in this browser so a class can use it. */
const KEY = 'rootcause:customCourse'

export function saveCustomCourse(course: Course) {
  try {
    localStorage.setItem(KEY, JSON.stringify(course))
  } catch {
    // Storage blocked or full: the course just cannot be picked for a class.
  }
}

export function readCustomCourse(): Course | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Course> | null
    return c && typeof c.title === 'string' && Array.isArray(c.concepts) && Array.isArray(c.questions) ? (c as Course) : null
  } catch {
    return null
  }
}
