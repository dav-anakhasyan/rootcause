import { describe, expect, it } from 'vitest'
import { linearAlgebra } from '../src/courses/linearAlgebra'
import { createMemoryStore } from './classStore.js'
import { classInfo, createClass, listClass } from './classes.js'
import { customId, parseCustomCourse } from './customCourse.js'

describe('custom course', () => {
  it('accepts a valid course and rejects broken ones', () => {
    expect(parseCustomCourse(linearAlgebra).title).toBe(linearAlgebra.title)
    const badPrereq = JSON.parse(JSON.stringify(linearAlgebra))
    badPrereq.concepts[1].prereqs = ['nope']
    expect(() => parseCustomCourse(badPrereq)).toThrow()
    const badAnswer = JSON.parse(JSON.stringify(linearAlgebra))
    badAnswer.questions[0].answer = 9
    expect(() => parseCustomCourse(badAnswer)).toThrow()
    expect(() => parseCustomCourse({ title: 'x' })).toThrow()
  })

  it('a class with its own course keeps it and serves it under its own id', async () => {
    const store = createMemoryStore()
    const made = await createClass(store, { name: '5B Notes', course: 'custom', courseData: linearAlgebra })
    expect(made.course).toBe(customId(made.code))
    expect(made.courseData).toMatchObject({ id: customId(made.code), title: linearAlgebra.title })

    const info = await classInfo(store, made.code)
    expect(info?.course).toBe(customId(made.code))
    expect(info?.courseData).toMatchObject({ id: customId(made.code) })

    const plain = await createClass(store, { name: 'Plain', course: 'linear-algebra' })
    expect((await classInfo(store, plain.code))?.course).toBe('linear-algebra')
    expect((await classInfo(store, plain.code))?.courseData).toBeUndefined()
  })

  it('refuses a custom class without a valid course', async () => {
    const store = createMemoryStore()
    await expect(createClass(store, { name: 'Bad', course: 'custom', courseData: { title: 'x' } })).rejects.toMatchObject({
      status: 400,
    })
    await expect(createClass(store, { name: 'Bad', course: 'custom' })).rejects.toMatchObject({ status: 400 })
  })

  it('the teacher list returns the course with the class', async () => {
    const store = createMemoryStore()
    const made = await createClass(store, { name: 'List', course: 'custom', courseData: linearAlgebra })
    const list = await listClass(store, { code: made.code, key: made.key })
    expect(list.course).toBe(customId(made.code))
    expect(list.courseData).toMatchObject({ id: customId(made.code) })
  })
})
