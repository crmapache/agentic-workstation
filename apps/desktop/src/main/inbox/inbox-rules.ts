import { ASK_TEXT_MAX } from '@shared/ask-text'
import type {
  InboxItem,
  InboxKind,
  InboxTone,
  InboxAction,
  InboxOrigin,
  InboxProgress,
  InboxRunTarget,
  InboxActionKind,
  InboxProgressState,
} from '@shared/inbox'
import { INBOX_RATINGS, isInboxAsking } from '@shared/inbox'
import type { InboxTidied } from '@shared/inbox-tidy'
import type { ProviderId } from '@shared/providers'
import { isProviderId } from '@shared/providers'
import { DAY_MS } from '@shared/time-units'

import { blankItem, questionsOf } from './inbox-items'

/** Закрытые помнятся месяц и не больше этого числа: это лента, а не архив. */
export const DONE_KEPT = 200

/**
 * Прочитанных открытых отчётов и сообщений - не больше этого: ежечасное задание с отчётом иначе
 * копило бы их сотнями. Вопросы и непрочитанное не считаются и не уходят.
 */
export const OPEN_READ_KEPT = 100
const DONE_DAYS_MS = 30 * DAY_MS

/** Просьба с диска - вызов или план: целиком и место под пометку об урезании. */
const ASK_STORED = ASK_TEXT_MAX + 100

/**
 * Сколько просьбы остаётся, когда на неё ответили: лента помнит сотни закрытых месяц, и целые
 * файлы внутри вызовов раздули бы её книгу. Весь вызов - в прогоне.
 */
export const CLOSED_TEXT_MAX = 8_000

const closedTexts = ({
  body,
  detail,
  detailCut,
}: InboxItem): Pick<InboxItem, 'body' | 'detail' | 'detailCut'> => ({
  body: body.slice(0, CLOSED_TEXT_MAX),
  detail: detail.slice(0, CLOSED_TEXT_MAX),
  detailCut: detailCut || Math.max(body.length, detail.length) > CLOSED_TEXT_MAX,
})

const KINDS: readonly InboxKind[] = [
  'question',
  'permission',
  'plan',
  'report',
  'failure',
  'message',
  'reminder',
]
const TONES: readonly InboxTone[] = ['info', 'attention', 'success', 'danger']
const ACTION_KINDS: readonly InboxActionKind[] = [
  'reply',
  'open',
  'dismiss',
  'allow',
  'deny',
  'approve',
  'revise',
  'answer',
  'showRun',
  'openChat',
  'runAgain',
  'resume',
  'showCalendar',
  'syncCalendar',
  'openVault',
  'run',
]

const PROGRESS_STATES: readonly InboxProgressState[] = [
  'queued',
  'running',
  'done',
  'failed',
  'stopped',
  'quiet',
  'sent',
]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown, max = 8_000) => (typeof value === 'string' ? value.slice(0, max) : '')

const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** Цель кнопки run с диска; чужая и битая - null, и такая кнопка уже ничего не запустит. */
const runOf = (raw: unknown): InboxRunTarget | null => {
  if (!isRecord(raw)) return null
  if (raw['kind'] === 'task' && typeof raw['taskId'] === 'string' && raw['taskId']) {
    return { kind: 'task', taskId: text(raw['taskId'], 64), text: text(raw['text'], 4000) }
  }
  if (raw['kind'] === 'card' && typeof raw['cardId'] === 'string' && raw['cardId']) {
    return { kind: 'card', cardId: text(raw['cardId'], 64) }
  }

  return null
}

const actionOf = (raw: unknown): InboxAction[] => {
  if (!isRecord(raw)) return []

  const kind = ACTION_KINDS.find((one) => one === raw['kind'])
  const run = kind === 'run' ? runOf(raw['run']) : null

  if (!kind || (kind === 'run' && !run)) return []

  return [
    {
      id: text(raw['id'], 40) || kind,
      kind,
      label: text(raw['label'], 80),
      value: text(raw['value'], 4096),
      primary: raw['primary'] === true,
      run,
    },
  ]
}

const progressOf = (raw: unknown): InboxProgress | null => {
  if (!isRecord(raw)) return null

  const state = PROGRESS_STATES.find((one) => one === raw['state'])

  return state ? { state, runId: text(raw['runId'], 64), at: number(raw['at']) } : null
}

const tidiedOf = (raw: unknown): InboxTidied | null =>
  isRecord(raw) ? { reason: text(raw['reason'], 300), wasRead: raw['wasRead'] === true } : null

const originOf = (raw: unknown): InboxOrigin => {
  if (!isRecord(raw)) return { kind: 'none' }

  if (raw['kind'] === 'task') {
    return { kind: 'task', taskId: text(raw['taskId'], 64), runId: text(raw['runId'], 64) }
  }

  if (raw['kind'] === 'chat') {
    return {
      kind: 'chat',
      // Уведомления до провайдеров (этап 5) присылали только разговоры Claude Code.
      provider: isProviderId(raw['provider']) ? raw['provider'] : 'claude',
      conversationId: text(raw['conversationId'], 64),
      sessionId: text(raw['sessionId'], 64),
    }
  }

  return { kind: 'none' }
}

/** Уведомление с диска; чужое и битое - пропускается. */
export const itemOf = (raw: unknown): InboxItem | null => {
  if (!isRecord(raw) || typeof raw['id'] !== 'string') return null

  const kind = KINDS.find((one) => one === raw['kind'])

  if (!kind) return null

  return blankItem({
    id: raw['id'],
    kind,
    tone: TONES.find((one) => one === raw['tone']) ?? 'info',
    title: text(raw['title'], 200),
    body: text(raw['body'], ASK_STORED),
    source: text(raw['source'], 200),
    projectPath: text(raw['projectPath'], 4096),
    origin: originOf(raw['origin']),
    actions: Array.isArray(raw['actions']) ? raw['actions'].flatMap(actionOf) : [],
    questions: questionsOf({ questions: raw['questions'] }),
    tool: text(raw['tool'], 200),
    detail: text(raw['detail'], ASK_STORED),
    detailCut: raw['detailCut'] === true,
    reason: text(raw['reason'], 40),
    requestId: text(raw['requestId'], 200),
    createdAt: number(raw['createdAt']),
    deliverAt: number(raw['deliverAt']),
    arrivedAt: number(raw['arrivedAt']),
    readAt: number(raw['readAt']),
    doneAt: number(raw['doneAt']),
    outcome: text(raw['outcome'], 120),
    tidied: tidiedOf(raw['tidied']),
    keep: raw['keep'] === true,
    key: text(raw['key'], 200),
    quiet: raw['quiet'] === true,
    progress: progressOf(raw['progress']),
    rating: INBOX_RATINGS.find((one) => one === raw['rating']) ?? null,
  })
}

/**
 * Вопрос прогона, оставшийся с прошлого запуска IDE: процесса, который спрашивал, нет - ответ
 * некуда отдать. Он закрывается, а оборванный прогон приходит своим уведомлением.
 */
export const settleStale = (item: InboxItem, now: number): InboxItem => {
  // Прогон, начатый кнопкой run, оборвала закрытая IDE (ADR 0243): «идёт» уже неправда. Ждущий в
  // очереди остаётся ждущим - очередь живёт в книге заданий.
  const settled =
    item.progress?.state === 'running'
      ? { ...item, progress: { ...item.progress, state: 'stopped' as const, at: now } }
      : item

  return settled.doneAt === 0 && settled.requestId
    ? { ...settled, ...closedTexts(settled), doneAt: now, outcome: 'withdrawn' }
    : settled
}

/** Закрыть: чем (подпись кнопки или слово) и когда; закрытое не трогается, длинное - началом. */
export const closeItem = (item: InboxItem, outcome: string, now: number): InboxItem =>
  item.doneAt === 0
    ? {
        ...item,
        ...closedTexts(item),
        doneAt: now,
        readAt: item.readAt || now,
        outcome,
      }
    : item

/** Закрыть уборкой ИИ (ADR 0290): с причиной и памятью, было ли прочитано, - чтобы вернуть как было. */
export const tidyItem = (item: InboxItem, reason: string, now: number): InboxItem =>
  item.doneAt === 0
    ? { ...closeItem(item, 'tidied', now), tidied: { reason, wasRead: item.readAt !== 0 } }
    : item

/**
 * Вернуть закрытое уборкой в ленту: открытым и таким же непрочитанным, как было. keep - человек вернул
 * его сам, и следующая уборка его не тронет. Закрытое иначе (кнопкой, крестиком) не возвращается: его
 * кнопка уже сработала.
 */
export const putBackItem = (item: InboxItem, keep: boolean): InboxItem =>
  item.doneAt !== 0 && item.tidied
    ? {
        ...item,
        doneAt: 0,
        outcome: '',
        readAt: item.tidied.wasRead ? item.readAt : 0,
        tidied: null,
        keep: item.keep || keep,
      }
    : item

/**
 * Новые первыми; закрытые - не старше месяца и не больше DONE_KEPT, прочитанные открытые без
 * вопроса - не больше OPEN_READ_KEPT.
 */
export const pruneItems = (items: readonly InboxItem[], now: number): InboxItem[] => {
  let done = 0
  let read = 0

  return [...items]
    .sort((left, right) => right.deliverAt - left.deliverAt || right.createdAt - left.createdAt)
    .filter((item) => {
      if (item.doneAt === 0) {
        if (item.readAt === 0 || isInboxAsking(item)) return true

        read += 1

        return read <= OPEN_READ_KEPT
      }

      if (now - item.doneAt > DONE_DAYS_MS) return false

      done += 1

      return done <= DONE_KEPT
    })
}

/**
 * Уведомление прислал этот разговор панели (ADR 0155): по вкладке или по сессии провайдера -
 * вкладку могли закрыть и открыть разговор из истории заново, под новым id.
 */
export const isFromChat = (
  item: InboxItem,
  chat: { provider: ProviderId; conversationIds: readonly string[]; sessionId: string },
): boolean => {
  const { origin } = item

  return (
    origin.kind === 'chat' &&
    origin.provider === chat.provider &&
    (chat.conversationIds.includes(origin.conversationId) ||
      (chat.sessionId !== '' && origin.sessionId === chat.sessionId))
  )
}

/** То же, что уже показано: заголовок, текст, причина, подробность и кнопки. */
const sameContent = (left: InboxItem, right: InboxItem): boolean =>
  left.title === right.title &&
  left.body === right.body &&
  left.reason === right.reason &&
  left.detail === right.detail &&
  left.tone === right.tone &&
  JSON.stringify(left.actions) === JSON.stringify(right.actions)

/**
 * Новое уведомление с ключом (ADR 0243): то же ключа в том же проекте заменяется на своём месте -
 * под прежним id и с прежним сроком в ленте, пока оно открыто, а время показа - новое. Закрытое
 * открывается заново. То же самое, что уже на виду, - тихо (same: без звука, баннера и метки New) и со
 * своей оценкой (ADR 0308), новое содержимое - без неё.
 * Вопросы прогонов ключом не заменяются. Без ключа и без прежнего - просто новое.
 */
export const keyedPost = (
  items: readonly InboxItem[],
  item: InboxItem,
  now: number,
): { posted: InboxItem; replaced: string | null; same: boolean } => {
  const due = item.deliverAt <= now
  const prior = item.key
    ? items.find(
        (one) =>
          one.key === item.key && one.projectPath === item.projectPath && !isInboxAsking(one),
      )
    : undefined

  if (!prior)
    return { posted: due ? { ...item, arrivedAt: now } : item, replaced: null, same: false }

  const shown = prior.doneAt === 0 && prior.arrivedAt > 0
  const same = shown && due && sameContent(prior, item)
  const posted: InboxItem = {
    ...item,
    id: prior.id,
    createdAt: prior.createdAt,
    deliverAt: due && shown ? prior.deliverAt : item.deliverAt,
    arrivedAt: due ? (same ? prior.arrivedAt : now) : 0,
    readAt: same ? prior.readAt : 0,
    rating: same ? prior.rating : null,
  }

  return { posted, replaced: prior.id, same }
}
