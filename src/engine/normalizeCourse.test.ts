import { describe, expect, it } from 'vitest'
import { DiagnosticModel } from './model'
import { normalizeCourse, type DraftCourse } from './normalizeCourse'

const q = (concept: string, answer = 0) => ({
  concept,
  prompt: `About ${concept}?`,
  options: ['a', 'b', 'c', 'd'],
  answer,
  explanation: 'because',
})
const c = (id: string, prereqs: string[] = []) => ({ id, name: id.toUpperCase(), prereqs, summary: 's', example: 'e' })

describe('normalizeCourse', () => {
  it('keeps a valid draft intact and the engine accepts it', () => {
    const draft: DraftCourse = {
      title: 'Fractions',
      concepts: [c('a'), c('b', ['a']), c('c', ['a', 'b'])],
      questions: ['a', 'b', 'c'].flatMap((x) => [q(x), q(x, 2)]),
    }
    const course = normalizeCourse(draft)
    expect(course.concepts.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(course.concepts[2].prereqs).toEqual(['a', 'b'])
    expect(course.questions).toHaveLength(6)
    expect(() => new DiagnosticModel(course)).not.toThrow()
  })

  it('removes cycles, self-loops and unknown prerequisites', () => {
    const course = normalizeCourse({
      title: 'T',
      concepts: [c('a', ['c', 'a', 'ghost']), c('b', ['a']), c('c', ['b'])],
      questions: ['a', 'b', 'c'].map((x) => q(x)),
    })
    expect(course.concepts.find((x) => x.id === 'a')!.prereqs).toEqual([])
    expect(() => new DiagnosticModel(course)).not.toThrow()
  })

  it('drops malformed questions', () => {
    const course = normalizeCourse({
      title: 'T',
      concepts: [c('a'), c('b'), c('c')],
      questions: [
        q('a'),
        q('b'),
        q('c'),
        { ...q('a'), answer: 7 },
        { ...q('a'), options: ['x', 'x', 'y', 'z'] },
        { ...q('nope') },
        { ...q('b'), prompt: '  ' },
      ],
    })
    expect(course.questions).toHaveLength(3)
  })

  it('drops unmeasurable concepts and reconnects the graph through them', () => {
    const course = normalizeCourse({
      title: 'T',
      concepts: [c('a'), c('mid', ['a']), c('b', ['mid']), c('d', ['b'])],
      questions: [q('a'), q('b'), q('d')],
    })
    expect(course.concepts.map((x) => x.id)).toEqual(['a', 'b', 'd'])
    expect(course.concepts.find((x) => x.id === 'b')!.prereqs).toEqual(['a'])
  })

  it('dedupes colliding ids and rejects drafts that are too small', () => {
    const course = normalizeCourse({
      title: 'T',
      concepts: [c('x'), { ...c('x'), name: 'Other' }, c('y', ['x']), c('z', ['y'])],
      questions: [q('x'), q('y'), q('z'), { ...q('x'), answer: 1 }],
    })
    expect(new Set(course.concepts.map((x) => x.id)).size).toBe(course.concepts.length)
    expect(course.questions.filter((x) => x.concepts[0] === 'x')).toHaveLength(2)
    expect(() => normalizeCourse({ title: 'T', concepts: [c('a')], questions: [q('a')] })).toThrow(/usable concept/)
  })
})
