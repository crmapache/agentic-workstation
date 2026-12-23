import type { TrackerCardFields } from './tracker'

/**
 * Текст карточки для полей сценария (ADR 0101): подстановки раскрываются при отправке, а не при
 * привязке, - правка карточки после привязки доезжает до сценария.
 */

/** Номер перед заголовком - так карточку подписывают плитка, окно и чип: «#412 Заголовок». */
export const numberedTitle = (card: { title: string; number: number | null }): string =>
  card.number === null ? card.title : `#${card.number} ${card.title}`

/**
 * Текст карточки: заголовок, подзаголовок и описание, а у главного процесса ещё и лог - комментарии
 * текстом (ADR 0236): что было по задаче после описания, тоже часть задачи для сценария.
 */
type CardText = Pick<TrackerCardFields, 'title' | 'subtitle' | 'description'> & {
  log?: string | undefined
}

/** Заголовок лога в тексте карточки: модель видит, что дальше - история работы, а не задача. */
const LOG_HEAD = 'Comments (the log of the work on this card, oldest first):'

/** Вся карточка одним текстом: заголовок, подзаголовок строкой ниже, описание абзацем, лог. */
export const cardText = (card: CardText): string =>
  [
    card.subtitle ? `${card.title}\n${card.subtitle}` : card.title,
    card.description,
    card.log ? `${LOG_HEAD}\n${card.log}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')

/**
 * Значение поля сценария с раскрытыми `{{card}}`, `{{title}}`, `{{subtitle}}`, `{{description}}` и
 * `{{comments}}` (лог карточки, ADR 0236).
 */
export const expandCardText = (template: string, card: CardText): string =>
  template.replace(
    /\{\{\s*(card|title|subtitle|description|comments)\s*\}\}/g,
    (_, name: string) => {
      if (name === 'card') return cardText(card)
      if (name === 'comments') return card.log ?? ''

      return card[name as 'title' | 'subtitle' | 'description']
    },
  )

/** Чем заполняется поле сценария, которое карточка не задала: первое - всей карточкой. */
export const defaultInputValue = (index: number): string => (index === 0 ? '{{card}}' : '')
