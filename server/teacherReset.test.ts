import { describe, expect, it } from 'vitest'
import { createMemoryStore } from './classStore.js'
import { login, me, resetPassword, signup } from './teachers.js'

describe('teacher password reset with a recovery code', () => {
  it('gives a recovery code at signup and resets the password with it', async () => {
    const store = createMemoryStore()
    const ana = await signup(store, { username: 'ana.reset', password: 'first password', email: 'teacher4@example.com' })
    expect(ana.recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)

    const reset = await resetPassword(store, {
      username: 'ana.reset',
      recoveryCode: ana.recoveryCode.toLowerCase().replace(/-/g, ' '),
      password: 'brand new password',
    })
    expect(reset.username).toBe('ana.reset')
    expect(reset.recoveryCode).not.toBe(ana.recoveryCode)
    expect((await me(store, reset.token)).username).toBe('ana.reset')

    await expect(login(store, { username: 'ana.reset', password: 'first password' })).rejects.toMatchObject({ status: 401 })
    const again = await login(store, { username: 'ana.reset', password: 'brand new password' })
    expect(again.username).toBe('ana.reset')
  })

  it('the old recovery code stops working after a reset', async () => {
    const store = createMemoryStore()
    const ana = await signup(store, { username: 'ana.old', password: 'first password', email: 'teacher5@example.com' })
    await resetPassword(store, { username: 'ana.old', recoveryCode: ana.recoveryCode, password: 'second password' })
    await expect(
      resetPassword(store, { username: 'ana.old', recoveryCode: ana.recoveryCode, password: 'third password' }),
    ).rejects.toMatchObject({ status: 401, message: 'Wrong username or recovery code.' })
  })

  it('refuses a wrong code, an unknown user and a short password with clear messages', async () => {
    const store = createMemoryStore()
    await signup(store, { username: 'ben.reset', password: 'first password', email: 'teacher6@example.com' })
    await expect(
      resetPassword(store, { username: 'ben.reset', recoveryCode: 'AAAA-AAAA-AAAA-AAAA', password: 'long enough' }),
    ).rejects.toMatchObject({ status: 401, message: 'Wrong username or recovery code.' })
    await expect(
      resetPassword(store, { username: 'nobody', recoveryCode: 'AAAA-AAAA-AAAA-AAAA', password: 'long enough' }),
    ).rejects.toMatchObject({ status: 401, message: 'Wrong username or recovery code.' })
    const ben = await signup(store, { username: 'ben.short', password: 'first password', email: 'teacher7@example.com' })
    await expect(
      resetPassword(store, { username: 'ben.short', recoveryCode: ben.recoveryCode, password: 'short' }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('accounts made before recovery codes existed cannot reset (same message as a wrong code)', async () => {
    const store = createMemoryStore()
    await signup(store, { username: 'legacy.t', password: 'first password', email: 'teacher8@example.com' })
    const rec = (await store.getTeacher((await import('node:crypto')).createHash('sha256').update('legacy.t').digest('hex')))!
    delete rec.recoveryHash
    delete rec.recoverySalt
    await store.saveTeacher((await import('node:crypto')).createHash('sha256').update('legacy.t').digest('hex'), rec)
    await expect(
      resetPassword(store, { username: 'legacy.t', recoveryCode: 'AAAA-AAAA-AAAA-AAAA', password: 'long enough' }),
    ).rejects.toMatchObject({ status: 401, message: 'Wrong username or recovery code.' })
  })
})

describe('recovery code format', () => {
  it('never contains filler text, across many signups', async () => {
    const store = createMemoryStore()
    for (let i = 0; i < 40; i++) {
      const t = await signup(store, { username: `fmt.${i}`, password: 'first password', email: `fmt${i}@example.com` })
      expect(t.recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    }
  })
})
