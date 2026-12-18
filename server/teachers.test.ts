import { describe, expect, it } from 'vitest'
import { createClass } from './classes.js'
import { createMemoryStore } from './classStore.js'
import { addClassFor, createClassFor, listClassFor, login, logout, me, signup } from './teachers.js'

describe('teachers', () => {
  it('signs up, makes and shares classes, and enforces login and ownership', async () => {
    const store = createMemoryStore()
    const ana = await signup(store, { username: 'ana.t', password: 'correct horse', email: 'teacher1@example.com' })
    expect(ana.username).toBe('ana.t')
    expect(await me(store, ana.token)).toEqual({ username: 'ana.t', classes: [] })

    const made = await createClassFor(store, ana.token, { name: 'Period 3', course: 'algebra' })
    expect(made).toEqual({ code: made.code, name: 'Period 3', course: 'algebra' })
    expect((await me(store, ana.token)).classes).toEqual([{ code: made.code, name: 'Period 3', course: 'algebra' }])

    const listed = await listClassFor(store, ana.token, { code: made.code })
    expect(listed).toMatchObject({ name: 'Period 3', course: 'algebra', submissions: [] })

    const ben = await signup(store, { username: 'ben', password: 'another pass', email: 'teacher2@example.com' })
    await expect(listClassFor(store, ben.token, { code: made.code })).rejects.toMatchObject({ status: 404 })

    await expect(login(store, { username: 'ana.t', password: 'wrong password' })).rejects.toMatchObject({
      status: 401,
      message: 'Wrong username or password.',
    })
    const again = await login(store, { username: 'ana.t', password: 'correct horse' })
    await logout(store, again.token)
    await expect(me(store, again.token)).rejects.toMatchObject({ status: 401, message: 'Please log in again.' })

    await expect(signup(store, { username: 'ANA.T', password: 'whatever pass', email: 'teacher3@example.com' })).rejects.toMatchObject({
      status: 409,
      message: 'This username is taken. Choose another one.',
    })

    const old = await createClass(store, { name: 'Old', course: 'linear-algebra' })
    const added = await addClassFor(store, ana.token, { code: old.code, key: old.key })
    expect(added).toEqual({ code: old.code, name: 'Old', course: 'linear-algebra' })
    expect((await me(store, ana.token)).classes).toHaveLength(2)
    await expect(addClassFor(store, ana.token, { code: old.code, key: 'wrong' })).rejects.toMatchObject({ status: 403 })
  })
})
