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

  it('asks before a secret goes into a field that shows it, even for a free entry, and never remembers it', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const { ask, asked } = asking('chat', null)
    const open = {
      purpose: 'screen' as const,
      where: 'an open field in Notes',
      screen: { field: 'shows' as const, app: 'com.apple.Notes', appName: 'Notes' },
    }

    kit.access.ask = ask

    // «В этом чате» карточка не предлагает: модель увидит значение наверняка, каждый раз решает человек.
    await kit.access.resolve(caller, { entry: id, field: 'password' }, open, signal)
    await expect(
      kit.access.resolve(caller, { entry: id, field: 'password' }, open, signal),
    ).rejects.toThrow('Focus the password field')
    expect(asked.map((one) => one.remember)).toEqual([false, false])
    expect(asked[0]?.reason).toContain('does not hide')
  })

  it('a password field gets a free entry without a question', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const { ask, asked } = asking()

    kit.access.ask = ask

    const resolved = await kit.access.resolve(
      caller,
      { entry: id, field: 'password' },
      {
        purpose: 'screen',
        where: 'a password field in iPhone Mirroring',
        screen: { field: 'hides', app: 'com.apple.ScreenContinuity', appName: 'iPhone Mirroring' },
      },
      signal,
    )

    expect(resolved).toMatchObject({ value: SECRET, asked: false })
    expect(asked).toEqual([])
  })

  it('a field the IDE cannot read: "in this chat" holds for that app in that chat only', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const { ask, asked } = asking('chat', null, null)
    const unread = (app: string) => ({
      purpose: 'screen' as const,
      where: `a field in ${app} the IDE cannot read`,
      screen: { field: 'unknown' as const, app, appName: app },
    })
    const password = { entry: id, field: 'password' }

    kit.access.ask = ask

    const first = await kit.access.resolve(caller, password, unread('mirroring'), signal)
    const again = await kit.access.resolve(caller, password, unread('mirroring'), signal)

    expect([first.asked, again.asked]).toEqual([true, false])
    expect(asked[0]).toMatchObject({
      remember: true,
      reason: expect.stringContaining('cannot tell') as unknown,
    })

    // Другое приложение и другой разговор - снова вопрос.
    await expect(
      kit.access.resolve(caller, password, unread('remote-desktop'), signal),
    ).rejects.toThrow('a field the IDE cannot read')
    await expect(
      kit.access.resolve(
        { ...caller, conversationId: 'chat-2' },
        password,
        unread('mirroring'),
        signal,
      ),
    ).rejects.toThrow('did not allow')
    expect(asked).toHaveLength(3)
  })

  it('no "in this chat" where it cannot be scoped: no app, no conversation', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft())
    const { ask, asked } = asking('chat', 'chat')
    const nameless = {
      purpose: 'screen' as const,
      where: 'a field in an app the IDE cannot read',
      screen: { field: 'unknown' as const, app: null, appName: '' },
    }

    kit.access.ask = ask

    await kit.access.resolve(caller, { entry: id, field: 'password' }, nameless, signal)
    await kit.access.resolve(caller, { entry: id, field: 'password' }, nameless, signal)

    expect(asked.map((one) => one.remember)).toEqual([false, false])
  })

  it('an asking entry in a field the IDE cannot read: one question, "in this chat" covers both', async () => {
    const kit = await secretsKit()
    const id = await kit.save(loginDraft({ access: 'ask' }))
    const { ask, asked } = asking('chat')
    const unread = {
      purpose: 'screen' as const,
      where: 'a field in iPhone Mirroring the IDE cannot read',
      screen: { field: 'unknown' as const, app: 'mirroring', appName: 'iPhone Mirroring' },
    }

    kit.access.ask = ask

    await kit.access.resolve(caller, { entry: id, field: 'password' }, unread, signal)
    await kit.access.resolve(caller, { entry: id, field: 'password' }, unread, signal)
    await kit.access.resolve(caller, { entry: id, field: 'password' }, onGithub, signal)

    expect(asked).toHaveLength(1)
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

    kit.access.announce = (_caller, _who, entry) => told.push(entry.title)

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

  it('a run with a grant sees only its own entries, wherever they live, under its own name', async () => {
    const kit = await secretsKit()
    const granted = await kit.save(loginDraft({ title: 'Work Outlook' }), OTHER)
    await kit.save(loginDraft())
    const run = {
      projectPath: '/data/calendar/Calendar',
      conversationId: 'calendar:work:1',
      only: [granted],
      who: 'Calendar · Work',
    }

    await expect(
      kit.access.resolve(run, { entry: granted, field: 'password' }, onGithub, signal),
    ).resolves.toMatchObject({ secret: true })
    await expect(
      kit.access.resolve(run, { entry: 'github', field: 'password' }, onGithub, signal),
    ).rejects.toThrow(SecretError)
    expect(kit.book.uses(granted)[0]).toMatchObject({ who: 'Calendar · Work', refused: false })
  })
})
