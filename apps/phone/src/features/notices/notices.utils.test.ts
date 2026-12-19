import { it, expect, describe } from 'vitest'

import type {
  InboxItemWire,
  InboxActionWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import {
  planOf,
  footerOf,
  outcomeOf,
  sectionsOf,
  takesWords,
  hasComputerButtons,
} from './notices.utils'

const button = (over: Partial<InboxActionWire> & Pick<InboxActionWire, 'id' | 'kind'>) => ({
  label: '',
  primary: false,
  card: null,
  url: null,
  ...over,
})

const item = (over: Partial<InboxItemWire> = {}): InboxItemWire => ({
  id: 'n1',
  kind: 'message',
  level: 'normal',
  tone: 'info',
  title: 'Deploy is ready',
  body: '',
  source: 'Release chat',
  project: null,
  tool: '',
  detail: '',
  createdAt: 1,
  arrivedAt: 1,
  readAt: 0,
  doneAt: 0,
  outcome: '',
  progress: null,
  actions: [],
  ...over,
})

describe('кнопки уведомления на телефоне (ADR 0245)', () => {
  it('reply, run и dismiss жмутся в IDE; open - карточкой или ссылкой, прочее - за столом', () => {
    expect(planOf(button({ id: 'a', kind: 'reply' }))).toBe('press')
    expect(planOf(button({ id: 'a', kind: 'run' }))).toBe('press')
    expect(planOf(button({ id: 'a', kind: 'dismiss' }))).toBe('press')
    expect(
      planOf(button({ id: 'a', kind: 'open', card: { projectKey: 'p-x', cardId: 'c1' } })),
    ).toBe('card')
    expect(planOf(button({ id: 'a', kind: 'open', url: 'https://ci.example/7' }))).toBe('link')
    expect(planOf(button({ id: 'a', kind: 'open' }))).toBe('computer')
    expect(planOf(button({ id: 'a', kind: 'allow' }))).toBe('computer')
  })

  it('поле своих слов - только у открытого с reply или run; погашенные кнопки - строкой', () => {
    const replying = item({ actions: [button({ id: 'b0', kind: 'reply' })] })

    expect(takesWords(replying)).toBe(true)
    expect(takesWords({ ...replying, doneAt: 5 })).toBe(false)
    expect(takesWords(item({ actions: [button({ id: 'b0', kind: 'open' })] }))).toBe(false)
    expect(hasComputerButtons(item({ actions: [button({ id: 'allow', kind: 'allow' })] }))).toBe(
      true,
    )
    expect(hasComputerButtons(replying)).toBe(false)
  })

  it('закрыть - одной кнопкой и последней: своя у уведомления или общая', () => {
    const own = item({
      actions: [button({ id: 'd', kind: 'dismiss' }), button({ id: 'r', kind: 'reply' })],
    })

    expect(footerOf(own)).toEqual({
      actions: [expect.objectContaining({ id: 'r' }), expect.objectContaining({ id: 'd' })],
      ownDismiss: true,
    })
    expect(footerOf(item()).ownDismiss).toBe(false)
  })
})

describe('лента уведомлений', () => {
  it('разделы - в порядке IDE', () => {
    const items = [item({ id: 'a' }), item({ id: 'b', doneAt: 3 }), item({ id: 'c' })]

    expect(sectionsOf(items).open.map((one) => one.id)).toEqual(['a', 'c'])
    expect(sectionsOf(items).closed.map((one) => one.id)).toEqual(['b'])
  })

  it('чем закрыто: слово, вид кнопки без подписи или подпись', () => {
    expect(outcomeOf(item({ outcome: 'dismissed' }))).toEqual({ kind: 'word', key: 'dismissed' })
    expect(
      outcomeOf(item({ outcome: 'run', actions: [button({ id: 'b0', kind: 'run' })] })),
    ).toEqual({ kind: 'action', key: 'run' })
    expect(outcomeOf(item({ outcome: 'Ship it' }))).toEqual({ kind: 'text', text: 'Ship it' })
  })
})
