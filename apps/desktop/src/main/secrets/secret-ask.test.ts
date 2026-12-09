import { it, expect, describe } from 'vitest'

import type { InboxItem } from '@shared/inbox'

import { askThrough } from './secret-ask'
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
})
