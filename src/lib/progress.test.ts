import { describe, expect, it } from 'vitest'
import { linearAlgebra } from '../courses/linearAlgebra'
import { algebra } from '../courses/algebra'
import { parseProgress } from './progress'

const courses = [linearAlgebra, algebra]
const qid = linearAlgebra.questions[0].id

describe('parseProgress', () => {
  it('returns the course and its answers', () => {
    const raw = JSON.stringify({ courseId: linearAlgebra.id, history: [{ questionId: qid, chosen: 0, correct: true }] })
    const p = parseProgress(raw, courses)
    expect(p?.course).toBe(linearAlgebra)
    expect(p?.history).toEqual([{ questionId: qid, chosen: 0, correct: true }])
  })

  it('rejects missing, broken, or unknown-course progress', () => {
    expect(parseProgress(null, courses)).toBeNull()
    expect(parseProgress('{not json', courses)).toBeNull()
    expect(parseProgress(JSON.stringify({ courseId: 'nope', history: [] }), courses)).toBeNull()
  })

  it('drops answers to questions the course does not have', () => {
    const raw = JSON.stringify({
      courseId: linearAlgebra.id,
      history: [{ questionId: 'gone', chosen: 0, correct: true }, { questionId: qid, chosen: 1, correct: false }],
    })
    expect(parseProgress(raw, courses)?.history.map((a) => a.questionId)).toEqual([qid])
  })
})
