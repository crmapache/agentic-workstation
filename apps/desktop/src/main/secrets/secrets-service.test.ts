import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach } from 'vitest'

import { SECRET_CLIPBOARD_MS } from '@shared/secrets'

import { APP, HOME, OTHER, loginDraft, secretsKit } from './secret-test-kit'

const SECRET = 'hunter2-Very$ecret'

afterEach(() => {
  vi.useRealTimers()
})

describe('SecretsService', () => {
  it('saves a login; the window gets no secret values until the eye is pressed', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft({ totp: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' }))
    const view = await kit.service.view(APP)

    expect(view.entries).toHaveLength(1)
    expect(view.entries[0]).toMatchObject({ title: 'GitHub', hasPassword: true, hasTotp: true })
    expect(JSON.stringify(view)).not.toContain(SECRET)
    expect(JSON.stringify(view)).not.toContain('GEZDGNBV')
    expect(await kit.service.reveal(APP, id, 'password')).toEqual({
      ok: true,
      value: SECRET,
      validUntil: null,
    })

    const code = await kit.service.reveal(APP, id, 'totp')

    expect(code.ok && /^\d{6}$/.test(code.value)).toBe(true)
  })

  it('keeps an untouched secret on edit and replaces a typed one', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())

    await kit.save(loginDraft({ id, title: 'GitHub work', password: undefined }))
    expect(kit.book.get(id)).toMatchObject({ title: 'GitHub work', password: SECRET })

    await kit.save(loginDraft({ id, password: 'new-Pass-123' }))
    expect(kit.book.get(id)?.password).toBe('new-Pass-123')
  })

  it('keeps the picked icon and gives the window null for an automatic one', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const iconInWindow = async () => (await kit.service.view(APP)).entries[0]?.icon

    expect(await iconInWindow()).toBeNull()

    await kit.save(loginDraft({ id, icon: 'figma' }))
    expect(await iconInWindow()).toBe('figma')

    await kit.save(loginDraft({ id, icon: null }))
    expect(await iconInWindow()).toBeNull()
  })

  it('shows a project entry only in its project, an everywhere entry in all, Home only shared', async () => {
    const kit = await secretsKit()

    await kit.save(loginDraft({ title: 'App only' }))
    await kit.save(loginDraft({ title: 'Google', scope: 'everywhere', urls: ['google.com'] }))

    const titles = async (path: string) =>
      (await kit.service.view(path)).entries.map((entry) => entry.title)

    expect(await titles(APP)).toEqual(['App only', 'Google'])
    expect(await titles(OTHER)).toEqual(['Google'])
    expect(await titles(HOME)).toEqual(['Google'])
    expect((await kit.service.view(HOME)).isHome).toBe(true)
  })

  it('a window of another project cannot open an entry by its id', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())

    expect(await kit.service.reveal(OTHER, id, 'password')).toEqual({ ok: false, code: 'notFound' })
  })

  it('delete leaves a mark without the secret values', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft({ note: 'recovery codes 1111 2222' }))

    expect((await kit.service.remove(APP, id)).ok).toBe(true)
    expect(kit.book.get(id)).toMatchObject({ deleted: true, password: '', note: '' })
    expect((await kit.service.view(APP)).entries).toEqual([])
  })

  it('refuses a bad draft with a code', async () => {
    const kit = await secretsKit()
    const codeOf = async (patch: Parameters<typeof loginDraft>[0]) => {
      const outcome = await kit.service.save(APP, loginDraft(patch))

      return outcome.ok ? 'ok' : outcome.code
    }

    expect(await codeOf({ title: '  ' })).toBe('badTitle')
    expect(await codeOf({ urls: ['not a site'] })).toBe('badUrl')
    expect(await codeOf({ totp: 'not a key!' })).toBe('badTotp')
    expect(await codeOf({ kind: 'env', vars: [{ id: 'v', name: '1BAD', value: 'x' }] })).toBe(
      'badName',
    )
    expect(await codeOf({ note: 'x'.repeat(20_001) })).toBe('tooLong')
  })

  it('copies through the clipboard and clears it after 30 s if it still holds the secret', async () => {
    vi.useFakeTimers()

    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const copied = await kit.service.copy(APP, id, 'password')

    expect(copied.ok).toBe(true)
    expect(kit.clipboard.text).toBe(SECRET)

    await vi.advanceTimersByTimeAsync(SECRET_CLIPBOARD_MS)

    expect(kit.clipboard.text).toBe('')
    expect((await kit.service.uses(APP, id))[0]).toMatchObject({ who: 'You', purpose: 'copy' })
  })

  it('does not clear what the person copied after the secret', async () => {
    vi.useFakeTimers()

    const kit = await secretsKit()
    const id = await kit.save(loginDraft())

    await kit.service.copy(APP, id, 'password')
    kit.clipboard.text = 'my own text'
    await vi.advanceTimersByTimeAsync(SECRET_CLIPBOARD_MS)

    expect(kit.clipboard.text).toBe('my own text')
  })

  it('writes the book only encrypted and reads it back', async () => {
    const kit = await secretsKit()

    await kit.save(loginDraft())
    await kit.book.flush()

    const raw = await readFile(join(kit.dir, 'secrets.vault'))

    expect(raw.toString('utf8')).not.toContain(SECRET)

    const again = await secretsKit({ dir: kit.dir })

    expect(again.book.all()[0]?.password).toBe(SECRET)
  })
})
