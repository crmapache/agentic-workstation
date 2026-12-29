import type { InboxItem, InboxAction } from '@shared/inbox'
import { canTidy, inboxCount, isInboxOpen, isInboxScheduled } from '@shared/inbox'

import type {
  InboxItemWire,
  InboxListWire,
  InboxTidyWire,
  InboxLevelWire,
  InboxActionWire,
  InboxSummaryWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import { isCardReference } from '../../inbox/inbox-cards'
import type { InboxPort, InboxSources } from './bridge-ports'
import type { Redact } from './fit'
import { asIs, sizeOf, cutText, fitValue, redactStrings } from './fit'
import {
  askUpTo,
  ASK_STEPS,
  cutAskWire,
  isAskOnPhone,
  questionsWire,
  takesFromPhone,
} from './inbox-asks'
import type { ProjectKeys } from './project-keys'
import { READ_BUDGET } from './reads-fit'

/**
 * Лента уведомлений IDE телефону (ADR 0245): открытые новые первыми, за ними недавно закрытые.
 * Кнопка open едет без своего адреса: телефону - карточка трекера ключом проекта и id или адрес
 * https, путь файла машины не едет вовсе. Тексты - без папок машины (redact), как всё на линии.
 */

/** Сколько закрытых уходит телефону: последние по времени закрытия, остальные - в IDE. */
export const CLOSED_ON_PHONE = 30

/**
 * Длиннее этого суть уведомления телефону урезается с пометкой: отчёт прогона бывает в несколько
 * экранов, и один не должен вытеснить из кадра соседей.
 */
export const BODY_ON_PHONE = 4 * 1024

/** Подробность сбоя и закрытого разрешения - строкой, не простынёй. */
const DETAIL_ON_PHONE = 1024

/** Прогон задания, приславший уведомление, - если его проект IDE телефону называла. */
const runOf = (item: InboxItem, keys: ProjectKeys): InboxItemWire['run'] => {
  if (item.origin.kind !== 'task' || !item.origin.runId) return null

  const projectKey = keys.keyOf(item.projectPath)

  return keys.pathOf(projectKey) ? { projectKey, runId: item.origin.runId } : null
}

/** Адрес, который телефон откроет своим браузером: только https, как ссылки встреч (ADR 0232). */
const urlOf = (value: string): string | null => {
  const trimmed = value.trim()

  return /^https:\/\//i.test(trimmed) ? trimmed : null
}

/** Уровень уведомления (ADR 0243): тихое - тихое при любом тоне. */
const levelOf = (item: InboxItem): InboxLevelWire =>
  item.quiet ? 'quiet' : item.tone === 'attention' ? 'attention' : 'normal'

/**
 * Кнопка проводом. Карточка кнопки open ищется только у открытого уведомления (у закрытого кнопок
 * на экране нет) и только та, чей проект IDE телефону называла: экран карточки просит доску по
 * ключу, а незнакомый ключ IDE не откроет.
 */
const actionWire = async (
  action: InboxAction,
  item: InboxItem,
  keys: ProjectKeys,
  sources: Pick<InboxSources, 'cardOf'>,
): Promise<InboxActionWire> => {
  const base = {
    id: action.id,
    kind: action.kind,
    label: action.label,
    primary: action.primary,
    atPhone: takesFromPhone(action.kind),
  }

  // Запись хранилища, которую ИИ просит заполнить (ADR 0260): телефон открывает её своим экраном
  // записи в проекте уведомления - едет только id, значений здесь нет.
  if (action.kind === 'openVault') {
    return { ...base, card: null, url: null, entry: isInboxOpen(item) ? action.value : null }
  }

  if (action.kind !== 'open' || !isInboxOpen(item)) return { ...base, card: null, url: null }

  if (!isCardReference(action.value)) return { ...base, card: null, url: urlOf(action.value) }

  const card = await sources.cardOf(action.value, item.projectPath)
  const projectKey = card ? keys.keyOf(card.projectPath) : null
  const known = card && projectKey && keys.pathOf(projectKey) !== null

  return { ...base, card: known ? { projectKey, cardId: card.cardId } : null, url: null }
}

const itemWire = async (
  item: InboxItem,
  keys: ProjectKeys,
  sources: Pick<InboxSources, 'cardOf'>,
): Promise<InboxItemWire> => ({
  id: item.id,
  kind: item.kind,
  level: levelOf(item),
  tone: item.tone,
  title: item.title,
  body: isAskOnPhone(item) ? item.body : cutText(item.body, BODY_ON_PHONE),
  source: item.source,
  project: item.projectPath
    ? { key: keys.keyOf(item.projectPath), name: keys.nameOf(item.projectPath) }
    : null,
  tool: item.tool,
  detail: isAskOnPhone(item) ? item.detail : cutText(item.detail, DETAIL_ON_PHONE),
  truncated: isAskOnPhone(item) && item.detailCut,
  createdAt: item.createdAt,
  arrivedAt: item.arrivedAt,
  readAt: item.readAt,
  doneAt: item.doneAt,
  outcome: item.outcome,
  tidied: item.tidied ? { reason: item.tidied.reason } : null,
  progress: item.progress ? { state: item.progress.state, at: item.progress.at } : null,
  actions: await Promise.all(item.actions.map((one) => actionWire(one, item, keys, sources))),
  deliverAt: item.deliverAt,
  // Вопросы - только ждущему ответа: у закрытого формы нет, а места в кадре они занимают много.
  questions: isAskOnPhone(item) ? questionsWire(item) : [],
  run: runOf(item, keys),
})

/**
 * Что видит телефон: открытые (показанные и не закрытые) в порядке ленты IDE - новые первыми, и
 * последние закрытые; отдельно - запланированные напоминания, ближние первыми (ADR 0259).
 */
export const inboxItemsWire = async (
  sources: Pick<InboxSources, 'items' | 'cardOf'>,
  keys: ProjectKeys,
): Promise<{ items: InboxItemWire[]; scheduled: InboxItemWire[] }> => {
  const items = sources.items()
  const open = items.filter(isInboxOpen)
  const closed = items
    .filter((item) => item.doneAt !== 0)
    .sort((first, second) => second.doneAt - first.doneAt)
    .slice(0, CLOSED_ON_PHONE)
  const later = items
    .filter(isInboxScheduled)
    .sort((first, second) => first.deliverAt - second.deliverAt)
  const wire = (list: InboxItem[]) => Promise.all(list.map((item) => itemWire(item, keys, sources)))

  return { items: await wire([...open, ...closed]), scheduled: await wire(later) }
}

/** Уборка ленты (ADR 0290): есть ли что разбирать и что с ней сейчас. */
export const tidyWire = (sources: Pick<InboxSources, 'items' | 'tidy'>): InboxTidyWire => ({
  can: sources.items().some(canTidy),
  now: sources.tidy.view(),
})

/** Уборки в кадре теста ленты нет: разбирать нечего и ничего не идёт. */
const NO_TIDY: InboxTidyWire = { can: false, now: null }

/**
 * Лента в кадр: без папок машины целиком; не влезла - просьбы, на которые ждут ответа, короче
 * (ASK_STEPS), чтобы дошла каждая; и только потом - сколько влезает с начала: открытые впереди, и
 * отпадают старые закрытые, потом старые открытые (cut).
 */
export const fitInbox = (
  items: readonly InboxItemWire[],
  budget: number = READ_BUDGET,
  redact: Redact = asIs,
  later: readonly InboxItemWire[] = [],
  tidying: InboxTidyWire = NO_TIDY,
): InboxListWire => {
  const clean = redactStrings(items, redact) as InboxItemWire[]
  // Напоминания коротки и их немного: едут целиком, сколько влезет в четверть кадра.
  const scheduled = [...(fitValue(later, Math.floor(budget / 4), redact) ?? [])]
  const tidy = redactStrings(tidying, redact) as InboxTidyWire
  let shown = clean

  for (const limit of ASK_STEPS) {
    shown = clean.map((item) => askUpTo(item, limit))

    const whole: InboxListWire = { items: shown, cut: false, scheduled, tidy }

    if (sizeOf(whole) <= budget) return whole
  }

  let used = sizeOf({ items: [], cut: true, scheduled, tidy })
  const kept: InboxItemWire[] = []

  for (const item of shown) {
    const shorter = fitValue(item, budget - used)
    const fitted = shorter === null || shorter === item ? shorter : cutAskWire(item, shorter)
    const size = fitted ? sizeOf(fitted) + 1 : Number.POSITIVE_INFINITY

    if (!fitted || used + size > budget) break

    kept.push(fitted)
    used += size
  }

  return { items: kept, cut: true, scheduled, tidy }
}

/**
 * Уведомления в списке машины: номер перемены и сколько ждёт человека - то же число, что на
 * колокольчике окна (`inboxCount`). Пока лента не поднялась - null, поля в списке нет.
 */
export const inboxSummary = (port: InboxPort | undefined): InboxSummaryWire | null => {
  const sources = port?.sources

  return port && sources
    ? { revision: port.revision, count: inboxCount({ items: [...sources.items()] }) }
    : null
}
