import type { Question, QuestionAnswers } from '@shared/conversation'
import type { InboxItem, InboxState } from '@shared/inbox'
import { isInboxOpen, isInboxAsking, isInboxScheduled } from '@shared/inbox'

import { PREVIEW_MAX, PREVIEW_LINES, TOAST_HIDE_MS } from './inbox.constants'
import type { InboxTab } from './inbox.types'

type InboxItems = Pick<InboxState, 'items'>

/** Уведомления вкладки: входящие и закрытые - новые первыми, запланированные - ближние первыми. */
export const itemsOf = (state: InboxItems | undefined, tab: InboxTab): InboxItem[] => {
  const items = state?.items ?? []

  if (tab === 'open') return items.filter((item) => isInboxOpen(item))
  if (tab === 'done') return items.filter((item) => item.doneAt !== 0)

  return items
    .filter((item) => isInboxScheduled(item))
    .sort((left, right) => left.deliverAt - right.deliverAt)
}

/** Вкладка, на которой уведомление стоит сейчас. */
export const tabOf = (item: InboxItem): InboxTab =>
  item.doneAt !== 0 ? 'done' : isInboxScheduled(item) ? 'scheduled' : 'open'

/**
 * Через сколько карточка уходит из угла сама: отчёт и сообщение - через TOAST_HIDE_MS, всё есть на
 * виде уведомлений. Вопрос прогона, «нужно внимание» и напоминание (о звонке из календаря, от ИИ
 * на время) стоят, пока их не закроют (undefined): человек мог отойти, а напоминание - про срок.
 */
export const toastCloseMs = (item: InboxItem): number | undefined =>
  isInboxAsking(item) || item.tone === 'attention' || item.kind === 'reminder'
    ? undefined
    : TOAST_HIDE_MS

export const tabCounts = (state: InboxItems | undefined): Record<InboxTab, number> => ({
  open: itemsOf(state, 'open').length,
  scheduled: itemsOf(state, 'scheduled').length,
  done: itemsOf(state, 'done').length,
})

/**
 * Ответ на вопросы AskUserQuestion: своё слово главнее выбранного, выбранные варианты - через
 * запятую, как это делает панель. null - на какой-то вопрос ответа нет.
 */
export const answersOf = (
  questions: readonly Question[],
  picks: Record<string, string[]>,
  own: Record<string, string>,
): QuestionAnswers | null => {
  const answers: QuestionAnswers = {}

  for (const { question } of questions) {
    const said = own[question]?.trim() ?? ''
    const picked = picks[question] ?? []
    const answer = said || picked.join(', ')

    if (!answer) return null

    answers[question] = answer
  }

  return answers
}

/** Выбор варианта: у вопроса с одним ответом - замена, с несколькими - переключение. */
export const togglePick = (current: readonly string[], label: string, multi: boolean) => {
  if (!multi) return [label]

  return current.includes(label) ? current.filter((one) => one !== label) : [...current, label]
}

/**
 * Суть уведомления для карточки в углу окна: первые строки без разметки. Строки остаются
 * строками - время звонка и место, пункты списка не слипаются в одну фразу.
 */
export const previewOf = (item: InboxItem): string => {
  const said =
    item.kind === 'question'
      ? (item.questions[0]?.question ?? '')
      : item.kind === 'permission'
        ? [item.tool, item.detail].filter(Boolean).join(': ')
        : item.body
  // Разметку Markdown - прочь, но «#12» в тексте - не заголовок: решётка уходит только в начале строки.
  const lines = said
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*#+\s*/, '')
        .replace(/[`*_>]/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
  const shown = lines.slice(0, PREVIEW_LINES).join('\n')

  if (shown.length > PREVIEW_MAX) return `${shown.slice(0, PREVIEW_MAX - 1).trimEnd()}…`

  return lines.length > PREVIEW_LINES ? `${shown}…` : shown
}

/** Ответить можно сразу нажатием варианта: один вопрос, один ответ. */
export const answersAtOnce = (questions: readonly Question[]): boolean =>
  questions.length === 1 && questions[0]?.multiSelect === false

/** Прочитанные открытые без вопроса - их закрывает «Dismiss read» разом. */
export const readOf = (items: readonly InboxItem[]): string[] =>
  items.filter((item) => item.readAt !== 0 && !isInboxAsking(item)).map((item) => item.id)

/**
 * Раскрыта ли карточка на виде, пока человек её не трогал: ждущая ответа (вопрос, разрешение,
 * план) - да, свёрнутая прятала бы то, на чём стоит прогон; остальное - одна шапка.
 */
export const expandedByDefault = (item: InboxItem): boolean => isInboxAsking(item)

/**
 * Что стало прочитанным, побыв на виду: непрочитанные карточки, раскрытые выбором человека
 * (chosen - inbox.store) или сами. У свёрнутой видна одна шапка - суть ещё не читали, и метка
 * «New» с числом на иконке держатся, пока её не раскроют.
 */
export const readableOf = (
  items: readonly InboxItem[],
  chosen: Readonly<Record<string, boolean>>,
): string[] =>
  items
    .filter((item) => item.readAt === 0 && (chosen[item.id] ?? expandedByDefault(item)))
    .map((item) => item.id)
