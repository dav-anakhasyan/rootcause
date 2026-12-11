import { describe, expect, it } from 'vitest'
import { linearAlgebra } from '../courses/linearAlgebra'
import { algebra } from '../courses/algebra'
import { decodeStudentCode, encodeStudentCode } from './studentCode'

const courses = [linearAlgebra, algebra]
const answers = linearAlgebra.questions.slice(0, 5).map((q, i) => ({ questionId: q.id, correct: i % 2 === 0 }))

describe('student codes', () => {
  it('round-trips the course, name and answers', () => {
    const code = encodeStudentCode(linearAlgebra, '  Zoë Ana  ', answers)
    expect(code).toMatch(/^RC1-/)
    const d = decodeStudentCode(code, courses)
    expect(d.course.id).toBe(linearAlgebra.id)
    expect(d.name).toBe('Zoë Ana')
    expect(d.answers).toEqual(answers)
  })

  it('finds a code inside a chat line', () => {
    const code = encodeStudentCode(linearAlgebra, 'Ana', answers)
    const d = decodeStudentCode(`Ana: ${code} thanks`, courses)
    expect(d.name).toBe('Ana')
    expect(d.answers).toHaveLength(5)
  })

  it('rejects a line with no code', () => {
    expect(() => decodeStudentCode('just some words', courses)).toThrow('Not a RootCause code')
  })

  it('rejects a code for a course the page does not have', () => {
    const algebraAnswers = algebra.questions.slice(0, 2).map((q) => ({ questionId: q.id, correct: true }))
    const code = encodeStudentCode(algebra, 'Ana', algebraAnswers)
    expect(() => decodeStudentCode(code, [linearAlgebra])).toThrow("doesn't have")
  })
})
