import { describe, expect, it } from 'vitest'
import { createMemoryStore } from './classStore.js'
import { login, requestReset, resetWithToken, signup } from './teachers.js'

function mailbox() {
  const sent: { to: string; text: string }[] = []
  return { sent, send: async (to: string, _subject: string, text: string) => void sent.push({ to, text }) }
}

describe('email password reset', () => {
  it('sends one link to the registered email and the link resets the password once', async () => {
    const store = createMemoryStore()
    await signup(store, { username: 'mail.t', password: 'first password', email: 'Teacher@Example.com' })
    const box = mailbox()
    expect(await requestReset(store, { username: 'mail.t', email: 'teacher@example.com', baseUrl: 'https://x.test' }, box.send)).toEqual({ ok: true })
    expect(box.sent).toHaveLength(1)
    const token = box.sent[0].text.match(/#reset=([A-Za-z0-9_-]+)/)![1]

    const done = await resetWithToken(store, { token, password: 'second password' })
    expect(done.username).toBe('mail.t')
    await expect(login(store, { username: 'mail.t', password: 'second password' })).resolves.toMatchObject({ username: 'mail.t' })
    await expect(resetWithToken(store, { token, password: 'third password' })).rejects.toMatchObject({ status: 401 })
  })

  it('sends nothing for a wrong email or unknown user, and gives the same answer', async () => {
    const store = createMemoryStore()
    await signup(store, { username: 'mail.u', password: 'first password', email: 'real@example.com' })
    const box = mailbox()
    await expect(requestReset(store, { username: 'mail.u', email: 'other@example.com', baseUrl: 'https://x.test' }, box.send)).resolves.toEqual({ ok: true })
    await expect(requestReset(store, { username: 'nobody', email: 'real@example.com', baseUrl: 'https://x.test' }, box.send)).resolves.toEqual({ ok: true })
    expect(box.sent).toHaveLength(0)
  })

  it('an expired or invalid link is refused', async () => {
    const store = createMemoryStore()
    await expect(resetWithToken(store, { token: 'not-a-real-token', password: 'long password' })).rejects.toMatchObject({ status: 401 })
  })

  it('a reset link cannot be used as a login session', async () => {
    const store = createMemoryStore()
    await signup(store, { username: 'mail.v', password: 'first password', email: 'v@example.com' })
    const box = mailbox()
    await requestReset(store, { username: 'mail.v', email: 'v@example.com', baseUrl: 'https://x.test' }, box.send)
    const token = box.sent[0].text.match(/#reset=([A-Za-z0-9_-]+)/)![1]
    const { me } = await import('./teachers.js')
    await expect(me(store, token)).rejects.toMatchObject({ status: 401 })
  })
})
