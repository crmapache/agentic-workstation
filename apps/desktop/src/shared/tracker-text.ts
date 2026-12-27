import type { TrackerCardFields } from './tracker'
import { dueKey } from './tracker-repeat'
import type { TrackerSubtask } from './tracker-subtasks'
import { subtaskProgress } from './tracker-subtasks'

/**
 * Текст карточки для полей сценария (ADR 0101): подстановки раскрываются при отправке, а не при
 * привязке, - правка карточки после привязки доезжает до сценария.
 */

/** Номер перед заголовком - так карточку подписывают плитка, окно и чип: «#412 Заголовок». */
export const numberedTitle = (card: { title: string; number: number | null }): string =>
  card.number === null ? card.title : `#${card.number} ${card.title}`

/**
 * Текст карточки: заголовок, подзаголовок, описание и подзадачи, а у главного процесса ещё и лог -
 * комментарии текстом (ADR 0236): что было по задаче после описания, тоже часть задачи для сценария.
 */
type CardText = Pick<TrackerCardFields, 'title' | 'subtitle' | 'description'> & {
  subtasks?: readonly TrackerSubtask[] | undefined
  log?: string | undefined
}

/**
 * Что делать с подзадачами - модели, которой досталась карточка: отмечать по ходу, а не разом в
 * конце, - по доске видно, где работа сейчас. Слова едут с самим списком: их видит и сценарий, и чат.
 */
const SUBTASKS_NOTE =
  'mark each one done with tracker_subtasks as soon as it is done and checked, not all at the end; one that waits is not yours to do until what it waits for has come'

/** Подзадачи списком: галочка, текст, день, чего ждёт и id - по нему их отмечают. */
export const subtasksText = (subtasks: readonly TrackerSubtask[]): string => {
  if (subtasks.length === 0) return ''

  const { done, count } = subtaskProgress(subtasks)
  const lines = subtasks.map((one) =>
    [
      `- [${one.done ? 'x' : ' '}] ${one.text}`,
      one.due ? `${one.waits ? 'check on' : 'on'} ${dueKey(one.due)}` : '',
      one.waits && !one.done ? `waits for ${one.waits}` : '',
      `id ${one.id}`,
    ]
      .filter(Boolean)
      .join(' - '),
  )

  return [`Subtasks (${done} of ${count} done; ${SUBTASKS_NOTE}):`, ...lines].join('\n')
}

/** Заголовок лога в тексте карточки: модель видит, что дальше - история работы, а не задача. */
const LOG_HEAD = 'Comments (the log of the work on this card, oldest first):'

/** Вся карточка одним текстом: заголовок, подзаголовок строкой ниже, описание, подзадачи, лог. */
export const cardText = (card: CardText): string =>
  [
    card.subtitle ? `${card.title}\n${card.subtitle}` : card.title,
    card.description,
    subtasksText(card.subtasks ?? []),
    card.log ? `${LOG_HEAD}\n${card.log}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')

/**
 * Значение поля сценария с раскрытыми `{{card}}`, `{{title}}`, `{{subtitle}}`, `{{description}}`,
 * `{{subtasks}}` (ADR 0296) и `{{comments}}` (лог карточки, ADR 0236).
 */
export const expandCardText = (template: string, card: CardText): string =>
  template.replace(
    /\{\{\s*(card|title|subtitle|description|subtasks|comments)\s*\}\}/g,
    (_, name: string) => {
      if (name === 'card') return cardText(card)
      if (name === 'comments') return card.log ?? ''
      if (name === 'subtasks') return subtasksText(card.subtasks ?? [])

      return card[name as 'title' | 'subtitle' | 'description']
    },
  )

/** Чем заполняется поле сценария, которое карточка не задала: первое - всей карточкой. */
export const defaultInputValue = (index: number): string => (index === 0 ? '{{card}}' : '')
