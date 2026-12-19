import { it, expect, describe } from 'vitest'

import { SecretError } from './secret-access'
import type { SecretConfirm } from './secret-ask'
import type { SecretChange } from './secret-change'
import { SecretEdits } from './secret-edits'
import { APP, OTHER, loginDraft, secretsKit } from './secret-test-kit'

const SECRET = 'hunter2-Very$ecret'
const caller = { projectPath: APP, conversationId: 'chat-1' }
const signal = new AbortController().signal

/** Пустая правка: тест задаёт только то, что меняет. */
const change = (patch: Partial<SecretChange>): SecretChange => ({
  addSites: [],
  removeSites: [],
  fields: {},
  removeFields: [],
  addVars: [],
  ...patch,
})

/**
 * Хранилище с правкой ИИ и карточкой, которая отвечает заранее данными ответами; before -
 * что случается, пока карточка ждёт (правка в окне, удаление).
 */
const editsKit = async (answers: boolean[], before: () => Promise<void> = async () => {}) => {
  const kit = await secretsKit()
  const edits = new SecretEdits(kit.access, kit.service)
  const asked: Parameters<SecretConfirm>[0][] = []

  edits.confirm = async (card) => {
    asked.push(card)
    await before()

    return answers.shift() ?? false
  }

  return { kit, edits, asked }
}

describe('SecretEdits', () => {
  it('adds sites only after the person says yes and shows them on the card', async () => {
    const { kit, edits, asked } = await editsKit([true])
    const id = await kit.save(loginDraft({ title: 'KVM', urls: ['https://192.168.8.1'] }))
    const result = await edits.update(
      caller,
      'kvm',
      change({ addSites: ['glkvm.com', 'https://glkvm.top'] }),
      signal,
    )

    expect(asked[0]).toMatchObject({
      what: 'change “KVM”',
      lines: ['+ site glkvm.com', '+ site https://glkvm.top'],
      yes: 'Apply',
    })
    expect(asked[0]?.body).toContain('typed on the new sites too')
    expect(result.changed).toEqual(['+ site glkvm.com', '+ site https://glkvm.top'])
    expect(kit.book.get(id)).toMatchObject({
      urls: ['https://192.168.8.1', 'glkvm.com', 'https://glkvm.top'],
      password: SECRET,
    })
  })

  it('changes nothing when the person says no', async () => {
    const { kit, edits } = await editsKit([false])
    const id = await kit.save(loginDraft())

    await expect(
      edits.update(caller, id, change({ title: 'GitHub work' }), signal),
    ).rejects.toThrow(/did not allow changing "GitHub"/)
    expect(kit.book.get(id)?.title).toBe('GitHub')
  })

  it('does not ask about a change that would not change anything or not save', async () => {
    const { kit, edits, asked } = await editsKit([true])
    const id = await kit.save(loginDraft())

    await expect(
      edits.update(caller, id, change({ addSites: ['github.com'] }), signal),
    ).rejects.toThrow(/Nothing to change/)
    await expect(
      edits.update(caller, id, change({ addSites: ['not a site'] }), signal),
    ).rejects.toThrow(/not a site address/)
    await expect(
      edits.update(caller, id, change({ removeSites: ['gitlab.com'] }), signal),
    ).rejects.toThrow(/has no site gitlab.com/)
    expect(asked).toHaveLength(0)
  })

  it('warns in bold when no sites are left: the password would go anywhere', async () => {
    const { kit, edits, asked } = await editsKit([true])
    const id = await kit.save(loginDraft())

    await edits.update(caller, id, change({ removeSites: ['github.com'] }), signal)

    expect(asked[0]).toMatchObject({ lines: ['- site https://github.com'] })
    expect(asked[0]?.body).toContain('could be typed on any site')
    expect(kit.book.get(id)?.urls).toEqual([])
  })

  it('sets open fields, never secret ones, and keeps the secrets of the entry', async () => {
    const { kit, edits } = await editsKit([true])
    const id = await kit.save(
      loginDraft({ fields: [{ id: 'f1', name: 'PIN', hidden: true, value: '987654' }] }),
    )

    await expect(
      edits.update(caller, id, change({ fields: { pin: '1' } }), signal),
    ).rejects.toThrow(/secret field/)

    const result = await edits.update(
      caller,
      id,
      change({ fields: { Account: '42' }, username: 'work@example.org' }),
      signal,
    )

    expect(result.changed).toEqual([
      'username: me@example.org → work@example.org',
      '+ field Account: 42',
    ])
    expect(kit.book.get(id)?.fields).toMatchObject([
      { name: 'PIN', hidden: true, value: '987654' },
      { name: 'Account', hidden: false, value: '42' },
    ])
    expect(JSON.stringify(result)).not.toContain('987654')
  })

  it('adds variable names to a keys entry and tells the AI to ask for the values', async () => {
    const { kit, edits } = await editsKit([true])
    const id = await kit.save(
      loginDraft({
        kind: 'env',
        title: 'Stripe',
        urls: [],
        vars: [{ id: 'v1', name: 'KEY', value: 'x' }],
      }),
    )
    const result = await edits.update(caller, id, change({ addVars: ['SECRET_KEY'] }), signal)

    expect(result.next).toContain('SECRET_KEY')
    expect(kit.book.get(id)?.vars).toMatchObject([
      { name: 'KEY', value: 'x' },
      { name: 'SECRET_KEY', value: '' },
    ])
  })

  it('changes the icon to a known one and back to automatic', async () => {
    const { kit, edits, asked } = await editsKit([true, true])
    const id = await kit.save(loginDraft())

    await expect(edits.update(caller, id, change({ icon: 'my-cat' }), signal)).rejects.toThrow(
      /No icon "my-cat".*jira.*laptop/,
    )
    expect(asked).toHaveLength(0)

    await edits.update(caller, id, change({ icon: 'laptop' }), signal)

    expect(asked[0]?.lines).toEqual(['icon: automatic → laptop'])
    expect(kit.book.get(id)?.icon).toBe('laptop')

    await edits.update(caller, id, change({ icon: '' }), signal)

    expect(asked[1]?.lines).toEqual(['icon: laptop → automatic'])
    expect(kit.book.get(id)?.icon).toBe('')
  })

  it('moves an entry into a folder of its section by name', async () => {
    const { kit, edits } = await editsKit([true])
    const id = await kit.save(loginDraft())
    const saved = await kit.service.saveFolder(APP, { id: null, scope: 'project', name: 'KVM' })

    await edits.update(caller, id, change({ folder: 'kvm' }), signal)

    expect(kit.book.get(id)?.folder).toBe(saved.ok ? saved.id : 'none')
    await expect(edits.update(caller, id, change({ folder: 'Nope' }), signal)).rejects.toThrow(
      /No folder "Nope"/,
    )
  })

  it('lays the change over an edit the person made while the card waited', async () => {
    let id = ''
    const { kit, edits } = await editsKit([true], async () => {
      await kit.save(loginDraft({ id, title: 'GitHub', username: 'new@example.org' }))
    })

    id = await kit.save(loginDraft())
    await edits.update(caller, id, change({ addSites: ['gist.github.com'] }), signal)

    expect(kit.book.get(id)).toMatchObject({
      username: 'new@example.org',
      urls: ['https://github.com', 'gist.github.com'],
    })
  })

  it('deletes only after yes, and not an entry deleted while the card waited', async () => {
    const { kit, edits, asked } = await editsKit([false, true])
    const id = await kit.save(loginDraft({ totp: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' }))

    await expect(edits.remove(caller, id, signal)).rejects.toThrow(/did not allow deleting/)
    expect(kit.book.get(id)?.deleted).toBe(false)

    await expect(edits.remove(caller, 'GitHub', signal)).resolves.toEqual({ deleted: 'GitHub' })
    expect(asked[1]).toMatchObject({ what: 'delete “GitHub”', yes: 'Delete' })
    expect(asked[1]?.lines).toContain('filled: password, 2FA key')
    expect(JSON.stringify(asked)).not.toContain(SECRET)
    expect(kit.book.get(id)).toMatchObject({ deleted: true, password: '' })

    let other = ''
    const late = await editsKit([true], async () => {
      await late.kit.service.remove(APP, other)
    })

    other = await late.kit.save(loginDraft())
    await expect(late.edits.update(caller, other, change({ title: 'X' }), signal)).rejects.toThrow(
      /deleted or closed to AI while the person was deciding/,
    )
  })

  it('refuses entries closed to AI, other projects and processes with a permit', async () => {
    const { kit, edits, asked } = await editsKit([true])
    const closed = await kit.save(loginDraft({ title: 'Bank', access: 'deny' }))
    const elsewhere = await kit.save(loginDraft({ title: 'Other' }), OTHER)

    await expect(edits.remove(caller, closed, signal)).rejects.toThrow(/closed "Bank" to AI/)
    await expect(edits.remove(caller, elsewhere, signal)).rejects.toThrow(SecretError)
    await expect(
      edits.remove({ ...caller, only: [elsewhere], who: 'Calendar' }, elsewhere, signal),
    ).rejects.toThrow(/only use its own/)
    expect(asked).toHaveLength(0)
  })

  it('refuses while the IDE cannot ask', async () => {
    const { kit, edits } = await editsKit([])
    const id = await kit.save(loginDraft())

    edits.confirm = null

    await expect(edits.remove(caller, id, signal)).rejects.toThrow(/cannot ask right now/)
    expect(kit.book.get(id)?.deleted).toBe(false)
  })
})
