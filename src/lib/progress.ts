import type { Course } from '../engine/types'
import type { Answer } from '../views/Quiz'

const PROGRESS_KEY = 'rootcause:progress'

export interface SavedProgress {
  course: Course
  history: Answer[]
}

/** Reads an in-progress diagnostic; null if absent, unreadable, or for a course this page does not have. */
export function parseProgress(raw: string | null, courses: Course[]): SavedProgress | null {
  try {
    const saved = JSON.parse(raw ?? 'null')
    const course = courses.find((c) => c.id === saved?.courseId)
    if (!course || !Array.isArray(saved.history)) return null
    // Drop anything that no longer matches the course, so a stale entry cannot break the replay.
    const history = (saved.history as Answer[]).filter(
      (a) => typeof a?.correct === 'boolean' && course.questions.some((q) => q.id === a.questionId),
    )
    return { course, history }
  } catch {
    return null
  }
}

export function readProgress(courses: Course[]): SavedProgress | null {
  try {
    return parseProgress(sessionStorage.getItem(PROGRESS_KEY), courses)
  } catch {
    return null
  }
}

export function writeProgress(courseId: string, history: Answer[]) {
  try {
    sessionStorage.setItem(PROGRESS_KEY, JSON.stringify({ courseId, history }))
  } catch {
    // Storage blocked or full: the quiz still works, it just cannot resume after a reload.
  }
}

export function clearProgress() {
  try {
    sessionStorage.removeItem(PROGRESS_KEY)
  } catch {
    // Nothing stored, or storage blocked.
  }
}
