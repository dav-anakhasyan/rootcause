import { describe, expect, it } from 'vitest'
import { classInfo, createClass, listClass, normalizeCode, submit } from './classes.js'
import { createMemoryStore } from './classStore.js'

describe('classes', () => {
  it('creates a class, takes two submissions, and lists them newest first', async () => {
    const store = createMemoryStore()
    const made = await createClass(store, { name: 'Period 3', course: 'linear-algebra' })
    expect(made.code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/)

    expect(await classInfo(store, made.code.toLowerCase())).toEqual({ name: 'Period 3', course: 'linear-algebra' })

    await submit(store, { code: made.code, name: 'Ana', studentCode: 'RC1-aaaa' })
    await submit(store, { code: made.code, name: 'Ben', studentCode: 'RC1-bbbb' })
    const list = await listClass(store, { code: made.code, key: made.key })
    expect(list.submissions.map((s) => s.name)).toEqual(['Ben', 'Ana'])
  })

  it('rejects a wrong teacher key', async () => {
    const store = createMemoryStore()
    const made = await createClass(store, { name: 'Period 3', course: 'algebra' })
    await expect(listClass(store, { code: made.code, key: 'not-the-key' })).rejects.toThrow('This teacher link is not valid.')
  })

  it('rejects a malformed code and an unknown class', async () => {
    const store = createMemoryStore()
    await expect(submit(store, { code: 'ABC', name: 'Ana', studentCode: 'RC1-aaaa' })).rejects.toThrow(
      'No class with this code. Check it with your teacher.',
    )
    await expect(submit(store, { code: 'K7P4QX', name: 'Ana', studentCode: 'RC1-aaaa' })).rejects.toThrow(
      'No class with this code. Check it with your teacher.',
    )
  })

  it('rejects a class name over 40 characters', async () => {
    const store = createMemoryStore()
    await expect(createClass(store, { name: 'x'.repeat(41), course: 'algebra' })).rejects.toThrow(
      'Give the class a name, up to 40 characters.',
    )
  })

  it('normalizes codes', () => {
    expect(normalizeCode('k7p-4qx')).toBe('K7P4QX')
  })
})
