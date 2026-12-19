import { it, expect, describe } from 'vitest'

import type { InboxItem } from '@shared/inbox'

import { askThrough, confirmThrough } from './secret-ask'
import type { SecretQuestion } from './secret-ask'

const caller = { projectPath: '/work/app', conversationId: 'chat-1' }
const question = {
  caller,
  who: 'Claude Code · Teams',
  title: 'CMA · password',
  detail: 'screen: a field in iPhone Mirroring the IDE cannot read',
  reason: 'The IDE cannot tell whether this field hides what is typed.',
}

/** Уведомления: держат карточку и отвечают тем, что скажет тест. */
const inboxAnswering = (answer: Promise<string | null>) => {
  const held: InboxItem[] = []

  return {
    held,
    inbox: {
      hold: (item: InboxItem) => {
        held.push(item)

        return answer
      },
    },
  }
}

describe('vault question card', () => {
  it('offers "in this chat" only where the answer is remembered', async () => {
    const { inbox, held } = inboxAnswering(Promise.resolve('once'))
    const ask = askThrough(inbox, () => null)

    await ask({ ...question, remember: true }, new AbortController().signal)
    await ask({ ...question, remember: false }, new AbortController().signal)

    expect(held.map((item) => item.actions.map((one) => one.id))).toEqual([
      ['allow-once', 'allow-chat', 'deny'],
      ['allow-once', 'deny'],
    ])
    expect(held[0]).toMatchObject({ kind: 'permission', body: question.reason, tool: 'Vault' })
  })

  it('shows the question to the capsule while it waits and takes it back with any outcome', async () => {
    const seen: (SecretQuestion | string)[] = []
    const questions = {
      asked: (one: SecretQuestion) => seen.push(one),
      settled: (itemId: string) => seen.push(`settled ${itemId}`),
    }
    const { inbox, held } = inboxAnswering(Promise.reject(new Error('inbox closed')))
    const ask = askThrough(inbox, () => questions)

    await expect(
      ask({ ...question, remember: true }, new AbortController().signal),
    ).rejects.toThrow('inbox closed')

    const itemId = held[0]?.id ?? ''

    expect(seen).toEqual([
      { itemId, conversationId: 'chat-1', title: 'CMA · password', remember: true },
      `settled ${itemId}`,
    ])
  })

  it('asks to change an entry with the exact lines and only yes or no', async () => {
    const { inbox, held } = inboxAnswering(Promise.resolve('yes'))
    const confirm = confirmThrough(inbox)
    const yes = await confirm(
      {
        caller,
        who: 'Claude Code · KVM',
        what: 'change “KVM”',
        lines: ['+ site glkvm.com', '+ site glkvm.top'],
        body: 'Nothing changes until you press Apply.',
        yes: 'Apply',
      },
      new AbortController().signal,
    )

    expect(yes).toBe(true)
    expect(held[0]).toMatchObject({
      kind: 'permission',
      tone: 'attention',
      title: 'Claude Code · KVM wants to change “KVM”',
      tool: 'Vault',
      detail: '+ site glkvm.com\n+ site glkvm.top',
      projectPath: '/work/app',
    })
    expect(held[0]?.actions.map((one) => [one.kind, one.label])).toEqual([
      ['allow', 'Apply'],
      ['deny', 'Deny'],
    ])
    expect(held[0]?.requestId).toMatch(/^vault-edit-/)
  })

  it('takes a closed card or a dropped call as no', async () => {
    const { inbox } = inboxAnswering(Promise.resolve(null))
    const card = {
      caller,
      who: 'AI',
      what: 'delete “KVM”',
      lines: [],
      body: '',
      yes: 'Delete',
    }

    await expect(confirmThrough(inbox)(card, new AbortController().signal)).resolves.toBe(false)
  })
})
