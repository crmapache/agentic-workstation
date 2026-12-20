import type { InboxItem } from '@shared/inbox'

/** Уведомление для тестов окна: сообщение ИИ, показанное и непрочитанное. */
export const inboxItem = (patch: Partial<InboxItem> = {}): InboxItem => ({
  id: 'i',
  kind: 'message',
  tone: 'info',
  title: 'Build is ready',
  body: '',
  source: 'Release chat',
  projectPath: '',
  origin: { kind: 'none' },
  actions: [],
  questions: [],
  tool: '',
  detail: '',
  reason: '',
  requestId: '',
  createdAt: 1,
  deliverAt: 1,
  arrivedAt: 1,
  readAt: 0,
  doneAt: 0,
  outcome: '',
  key: '',
  quiet: false,
  progress: null,
  ...patch,
})
