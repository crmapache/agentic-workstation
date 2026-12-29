import { it, expect, describe } from 'vitest'

import type {
  InboxItemWire,
  InboxActionWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import {
  planOf,
  footerOf,
  isCutAsk,
  outcomeOf,
  ratingNow,
  sectionsOf,
  takesWords,
  askedQuestions,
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

const plan = (action: InboxActionWire, of: InboxItemWire = item()) => planOf(action, of)

describe('кнопки уведомления на телефоне (ADR 0245)', () => {
  it('reply, run и dismiss жмутся в IDE; open - карточкой или ссылкой, прочее - за столом', () => {
    expect(plan(button({ id: 'a', kind: 'reply' }))).toBe('press')
    expect(plan(button({ id: 'a', kind: 'run' }))).toBe('press')
    expect(plan(button({ id: 'a', kind: 'dismiss' }))).toBe('press')
    expect(plan(button({ id: 'a', kind: 'open', card: { projectKey: 'p-x', cardId: 'c1' } }))).toBe(
      'card',
    )
    expect(plan(button({ id: 'a', kind: 'open', url: 'https://ci.example/7' }))).toBe('link')
    expect(plan(button({ id: 'a', kind: 'open' }))).toBe('computer')
    expect(plan(button({ id: 'a', kind: 'approve', atPhone: false }))).toBe('computer')
  })

  it('allow и deny - когда IDE их принимает; IDE постарше без пометки - за столом (ADR 0257)', () => {
    expect(plan(button({ id: 'a', kind: 'allow', atPhone: true }))).toBe('press')
    expect(plan(button({ id: 'a', kind: 'deny', atPhone: true }))).toBe('press')
    expect(plan(button({ id: 'a', kind: 'allow', atPhone: false }))).toBe('computer')
    expect(plan(button({ id: 'a', kind: 'allow' }))).toBe('computer')
    // Вид, которого этот телефон не знает: нажать его он не умеет, что бы ни говорила IDE.
    expect(plan(button({ id: 'a', kind: 'resetCache', atPhone: true }))).toBe('computer')
  })

  it('просьба не целиком: плашка о начале, а allow жмётся (ADR 0307)', () => {
    const long = (atPhone: boolean) =>
      item({
        kind: 'permission',
        truncated: true,
        actions: [
          button({ id: 'yes', kind: 'allow', atPhone }),
          button({ id: 'no', kind: 'deny', atPhone: true }),
        ],
      })

    expect(isCutAsk(long(true))).toBe(true)
    expect(isCutAsk({ ...long(true), doneAt: 5 })).toBe(false)
    expect(isCutAsk({ ...long(true), kind: 'question' })).toBe(false)
    expect(plan(button({ id: 'yes', kind: 'allow', atPhone: true }), long(true))).toBe('press')
    expect(hasComputerButtons(long(true))).toBe(false)
    // IDE постарше длинную просьбу разрешить не даёт: телефон говорит об этом строкой.
    expect(hasComputerButtons(long(false))).toBe(true)
    expect(footerOf(long(true)).needsDismiss).toBe(false)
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
      needsDismiss: false,
    })
    expect(footerOf(item()).needsDismiss).toBe(true)
    // deny, который телефон не нажмёт, закрыть не заменяет.
    expect(footerOf(item({ actions: [button({ id: 'n', kind: 'deny' })] })).needsDismiss).toBe(true)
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

describe('кнопки прогона, календаря и хранилища (ADR 0259)', () => {
  const RUN = { projectKey: 'p-x', runId: 'r1' }

  it('прогон и его разговор - своими экранами, если прогон назван; календарь - всегда', () => {
    expect(plan(button({ id: 's', kind: 'showRun' }), item({ run: RUN }))).toBe('run')
    expect(plan(button({ id: 's', kind: 'showRun' }))).toBe('computer')
    expect(plan(button({ id: 'c', kind: 'openChat' }), item({ run: RUN }))).toBe('chat')
    expect(plan(button({ id: 'k', kind: 'showCalendar' }))).toBe('calendar')
    expect(
      plan(
        button({ id: 'v', kind: 'openVault', entry: 'e1' }),
        item({ project: { key: 'p-x', name: 'x' } }),
      ),
    ).toBe('vault')
    expect(plan(button({ id: 'v', kind: 'openVault', entry: 'e1' }))).toBe('computer')
  })

  it('план: Keep planning отказывает - общей «закрыть» рядом нет; вопросы - формой, урезанные - нет', () => {
    const planned = item({
      kind: 'plan',
      actions: [
        button({ id: 'a', kind: 'approve', atPhone: true }),
        button({ id: 'r', kind: 'revise', atPhone: true }),
      ],
    })
    const questions = [{ question: 'Q?', header: '', options: [], multiSelect: false }]

    expect(footerOf(planned).needsDismiss).toBe(false)
    expect(askedQuestions(item({ kind: 'question', questions }))).toEqual(questions)
    expect(askedQuestions(item({ kind: 'question', questions, truncated: true }))).toEqual([])
    expect(askedQuestions(item({ kind: 'question', questions, doneAt: 5 }))).toEqual([])
  })
})

describe('оценка на экране (ADR 0308)', () => {
  const sent = { isError: false, submittedAt: 100, variables: { rating: 'down' as const } }

  it('нажатая видна сразу, пока лента старше нажатия', () => {
    expect(ratingNow(null, sent, 90)).toBe('down')
    expect(ratingNow('down', { ...sent, variables: { rating: null } }, 90)).toBeNull()
  })

  it('пришла лента новее - верим ей: оценку могли сменить за столом', () => {
    expect(ratingNow('up', sent, 110)).toBe('up')
  })

  it('IDE отказала или не нажимали - как в ленте', () => {
    expect(ratingNow('up', { ...sent, isError: true }, 90)).toBe('up')
    expect(ratingNow('up', { ...sent, submittedAt: 0, variables: undefined }, 90)).toBe('up')
  })
})
