import type { InboxItem, InboxAction, InboxOutcome } from '@shared/inbox'
import type { InboxTidy } from '@shared/inbox-tidy'

import type { InboxCard, InboxSources } from '../bridge/bridge-ports'
import { PROJECT_PATH, CONVERSATION_ID } from './fake-ide'

/**
 * Лента уведомлений IDE для тестов телефона (ADR 0245): уведомления руками теста, нажатия и
 * поиск карточек пишутся вызовами, ответ нажатия - тот, что тест поставил.
 */

/** Показанное открытое сообщение ИИ из вкладки разговора проекта. */
export const noticeOf = (over: Partial<InboxItem> = {}): InboxItem => ({
  id: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e01',
  kind: 'message',
  tone: 'info',
  title: 'Deploy is ready',
  body: 'All checks passed.',
  source: 'Release chat',
  projectPath: PROJECT_PATH,
  origin: { kind: 'chat', provider: 'claude', conversationId: CONVERSATION_ID, sessionId: 's1' },
  actions: [],
  questions: [],
  tool: '',
  detail: '',
  detailCut: false,
  reason: '',
  requestId: '',
  createdAt: 1000,
  deliverAt: 1000,
  arrivedAt: 1000,
  readAt: 0,
  doneAt: 0,
  outcome: '',
  tidied: null,
  keep: false,
  key: '',
  quiet: false,
  progress: null,
  rating: null,
  ...over,
})

export const buttonOf = (over: Partial<InboxAction> & Pick<InboxAction, 'id' | 'kind'>) => ({
  label: '',
  value: '',
  primary: false,
  run: null,
  ...over,
})

export const fakeInbox = () => {
  const calls: unknown[][] = []
  const state: {
    items: InboxItem[]
    outcome: InboxOutcome | null
    cards: Map<string, InboxCard>
    tidy: InboxTidy | null
  } = { items: [], outcome: null, cards: new Map(), tidy: null }
  const view = () => ({ items: state.items, tidy: state.tidy })
  const sources: InboxSources = {
    items: () => state.items,
    act: (request) => {
      calls.push(['act', request])

      return Promise.resolve(state.outcome ?? { ok: true, state: view() })
    },
    dismiss: (itemIds) => {
      calls.push(['dismiss', [...itemIds]])

      return { ok: true, state: view() }
    },
    markRead: (itemIds) => calls.push(['markRead', [...itemIds]]),
    rate: (itemId, rating) => calls.push(['rate', itemId, rating]),
    remind: (request) => {
      calls.push(['remind', request])

      return state.outcome ?? { ok: true, state: view() }
    },
    clearDone: () => calls.push(['clearDone']),
    tidy: {
      view: () => state.tidy,
      start: () => calls.push(['tidy']),
      drop: () => calls.push(['dropTidy']),
      undo: () => calls.push(['undoTidy']),
      putBack: (itemId) => calls.push(['putBack', itemId]),
    },
    cardOf: (reference, projectPath) => {
      calls.push(['cardOf', reference, projectPath])

      return Promise.resolve(state.cards.get(reference) ?? null)
    },
  }

  return { state, calls, sources }
}
