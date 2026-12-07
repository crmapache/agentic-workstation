import { it, expect, describe } from 'vitest'

import { SecretError } from './secret-access'
import type { SecretAsk } from './secret-access'
import { APP, OTHER, loginDraft, secretsKit } from './secret-test-kit'

const SECRET = 'hunter2-Very$ecret'
const caller = { projectPath: APP, conversationId: 'chat-1' }
const signal = new AbortController().signal
const onGithub = {
  purpose: 'browser' as const,
  where: 'github.com',
  pageUrl: 'https://github.com/login',
}

/** Вопрос, который отвечает заранее данными ответами и помнит, о чём спросили. */
const asking = (...answers: (string | null)[]) => {
  const asked: Parameters<SecretAsk>[0][] = []
  const ask: SecretAsk = (question) => {
    asked.push(question)

    return Promise.resolve(answers.shift() ?? null)
  }

  return { ask, asked }
}

describe('SecretAccess', () => {
  it('lists entries with field names and never values', async () => {
    const kit = await secretsKit()

    await kit.save(
      loginDraft({
        totp: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        fields: [
          { id: 'f1', name: 'Account', hidden: false, value: '42' },
          { id: 'f2', name: 'PIN', hidden: true, value: '987654' },
        ],
      }),
    )

    const {
      entries: [entry],
    } = await kit.access.list(caller)
    const text = JSON.stringify(entry)

    expect(entry).toMatchObject({
      title: 'GitHub',
      username: 'me@example.org',
      secrets: ['password', 'totp', 'PIN'],
      fields: { Account: '42' },
    })
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('987654')
    expect(text).not.toContain('GEZDGNBV')
  })

  it('fills a password onto its own site and writes the use down', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const resolved = await kit.access.resolve(
      caller,
      { entry: 'github', field: 'password' },
      onGithub,
      signal,
    )

    expect(resolved).toMatchObject({ value: SECRET, label: 'password', secret: true })
    expect(kit.book.uses(id)[0]).toMatchObject({
      purpose: 'browser',
      where: 'github.com',
      refused: false,
    })
  })

  it('refuses a password on another site and writes the refusal down', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const elsewhere = { ...onGithub, where: 'github.evil.io', pageUrl: 'https://github.evil.io' }

    await expect(
      kit.access.resolve(caller, { entry: id, field: 'password' }, elsewhere, signal),
    ).rejects.toThrow(SecretError)
    expect(kit.book.uses(id)[0]?.refused).toBe(true)
  })

  it('gives a username anywhere: it is no secret', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const elsewhere = { ...onGithub, pageUrl: 'https://example.org' }
    const resolved = await kit.access.resolve(
      caller,
      { entry: id, field: 'username' },
      elsewhere,
      signal,
    )

    expect(resolved).toMatchObject({ value: 'me@example.org', secret: false })
  })

  it('refuses an entry closed to AI and an entry of another project', async () => {
    const kit = await secretsKit()
    const closed = await kit.save(loginDraft({ title: 'Closed', access: 'deny' }))

    await expect(
      kit.access.resolve(caller, { entry: closed, field: 'password' }, onGithub, signal),
    ).rejects.toThrow('closed')
    await expect(
      kit.access.resolve(
        { ...caller, projectPath: OTHER },
        { entry: closed, field: 'password' },
        onGithub,
        signal,
      ),
    ).rejects.toThrow('No vault entry')
  })

  it('asks the person for an asking entry; "in this chat" is remembered for that chat', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft({ access: 'ask' }))
    const { ask, asked } = asking('chat', null)

    kit.access.ask = ask

    await kit.access.resolve(caller, { entry: id, field: 'password' }, onGithub, signal)
    await kit.access.resolve(caller, { entry: id, field: 'password' }, onGithub, signal)

    expect(asked).toHaveLength(1)

    await expect(
      kit.access.resolve(
        { ...caller, conversationId: 'chat-2' },
        { entry: id, field: 'password' },
        onGithub,
        signal,
      ),
    ).rejects.toThrow('did not allow')
    expect(asked).toHaveLength(2)
  })

  it('asks before a secret goes into a field that shows it, even for a free entry', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const { ask, asked } = asking(null)
    const screen = { purpose: 'screen' as const, where: 'a field on screen', shown: true }

    kit.access.ask = ask

    await expect(
      kit.access.resolve(caller, { entry: id, field: 'password' }, screen, signal),
    ).rejects.toThrow('Focus the password field')
    expect(asked[0]?.reason).toContain('does not hide')
  })

  it('makes a login with a generated password it never returns', async () => {
    const kit = await secretsKit()
    const made = await kit.access.generate(caller, {
      title: 'Linear',
      urls: ['linear.app'],
      username: 'me@example.org',
      length: 24,
      everywhere: false,
      folder: null,
    })
    const password = kit.book.get(made.id)?.password ?? ''

    expect(password).toHaveLength(24)
    expect(JSON.stringify(made)).not.toContain(password)
  })

  it('prepares an entry without values and tells the person', async () => {
    const kit = await secretsKit()
    const told: string[] = []

    kit.access.announce = (_caller, _who, title) => told.push(title)

    const made = await kit.access.prepare(caller, {
      title: 'Stripe test',
      kind: 'env',
      urls: [],
      username: '',
      vars: ['STRIPE_KEY'],
      everywhere: false,
      folder: null,
    })

    expect(told).toEqual(['Stripe test'])
    expect(kit.book.get(made.id)?.vars).toMatchObject([{ name: 'STRIPE_KEY', value: '' }])
    await expect(
      kit.access.resolveVars(caller, made.id, { purpose: 'command', where: 'curl' }, signal),
    ).rejects.toThrow('no filled variables')
  })

  it('gives all filled variables of a keys entry at once', async () => {
    const kit = await secretsKit()
    const id = await kit.save(
      loginDraft({
        kind: 'env',
        title: 'Stripe',
        urls: [],
        vars: [
          { id: 'a', name: 'STRIPE_KEY', value: 'sk_test_123456' },
          { id: 'b', name: 'STRIPE_HOOK', value: 'whsec_abcdef' },
        ],
      }),
    )

    expect(
      await kit.access.resolveVars(caller, id, { purpose: 'command', where: 'curl' }, signal),
    ).toEqual({ STRIPE_KEY: 'sk_test_123456', STRIPE_HOOK: 'whsec_abcdef' })
  })
})
