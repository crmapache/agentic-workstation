import { it, expect, describe } from 'vitest'

import type { InboxItem } from '@shared/inbox'

import { fillAskItem, settleFillAsks } from './secret-fill-ask'
import { APP, loginDraft, secretsKit } from './secret-test-kit'

const caller = { projectPath: APP, conversationId: null }

/** Лента уведомлений в памяти: что закрыто и каким словом. */
const inboxOf = (items: InboxItem[]) => {
  const closed: [string, string][] = []

  return {
    closed,
    inbox: {
      all: () => items.filter((item) => !closed.some(([id]) => id === item.id)),
      close: (id: string, outcome: string) => closed.push([id, outcome]),
    },
  }
}

describe('уведомление «впиши значения» (ADR 0260)', () => {
  it('кнопка открывает запись, ключ - по записи', () => {
    const item = fillAskItem(caller, 'Claude Code · Deploy', { id: 'e1', title: 'Stripe' })

    expect(item.actions.map((one) => [one.kind, one.value])).toEqual([
      ['openVault', 'e1'],
      ['dismiss', ''],
    ])
    expect(item.key).toBe('vault-fill:e1')
    expect(item.projectPath).toBe(APP)
  })

  it('закрывается, когда ждать нечего: заполнено - answered, удалено - withdrawn', async () => {
    const kit = await secretsKit()
    const empty = await kit.save(loginDraft({ title: 'Bank', password: undefined }))
    const filled = await kit.save(loginDraft({ title: 'GitHub' }))
    const gone = await kit.save(loginDraft({ title: 'Old', password: undefined }))
    const asks = [empty, filled, gone].map((id) => fillAskItem(caller, 'AI', { id, title: id }))
    const { inbox, closed } = inboxOf(asks)

    await kit.service.remove(APP, gone)
    settleFillAsks(inbox, kit.book)

    expect(closed).toEqual([
      [asks[1]?.id, 'answered'],
      [asks[2]?.id, 'withdrawn'],
    ])

    await kit.service.save(APP, { ...loginDraft({ title: 'Bank' }), id: empty, password: 'p4ss' })
    settleFillAsks(inbox, kit.book)

    expect(closed.at(-1)).toEqual([asks[0]?.id, 'answered'])
  })
})
