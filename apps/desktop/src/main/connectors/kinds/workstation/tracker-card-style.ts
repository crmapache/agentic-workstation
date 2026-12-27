import type { TrackerCard, TrackerCardFields } from '@shared/tracker'
import type { TrackerSubtaskFields } from '@shared/tracker-subtasks'

import { ArgumentError } from '../native-tools'

/**
 * Вид карточки, который держат инструменты (ADR 0298): заголовок говорит, что сделать, описание начинается
 * словами, а не ссылкой или чужим сообщением, комментарий - одна мысль. Проверка стоит здесь, а не в
 * хуках проектов: фоновые задания не читают ни хуков, ни инструкций, а карточки пишут чаще всех. Только
 * для моделей: человек в окне IDE пишет как хочет. Числа - предел, а не цель; отказ говорит, что поправить.
 */
export const CARD_STYLE = {
  title: 70,
  subtitle: 100,
  subtask: 120,
  comment: 600,
  /** Вместе с цитатами: чужое сообщение приводят целиком, если оно короткое. */
  quoted: 2_000,
} as const

type StyledFields = Partial<
  Pick<TrackerCardFields, 'title' | 'subtitle' | 'description'> & { done: boolean }
>

const lengthOf = (text: string): number => Array.from(text.trim()).length

const tooLong = (what: string, text: string, limit: number, hint: string): string | null => {
  const length = lengthOf(text)

  return length > limit ? `${what} is ${length} characters, up to ${limit}. ${hint}` : null
}

/** Черта, под которой в описании лежат ссылки, цитаты и детали. */
const RULE = /^\s{0,3}-{3,}\s*$/m
const QUOTE = /^\s*>/
const LINK = /https?:\/\//
/** Первая строка, с которой описание не начинают: цитата, список, заголовок, таблица, код, ссылка, команда. */
const NOT_WORDS = /^\s*(?:>|[-*+]\s|\d+[.)]\s|#{1,6}\s|\||```|!\[|\[?https?:\/\/|\/[a-z][\w-]*)/i
const HEADING = /^\s*(?:#{1,6}\s|\*\*[^*]+(?:\*\*:?\s*$|:\*\*))/

const DESCRIPTION_SHAPE =
  'Start with one to three short paragraphs in your own words: what the task is and why. Then "Done when: ...". Then a line --- and under it links, quotes, the ticket and details.'

/** Что не так с описанием; пусто - так и пишут. */
const descriptionFault = (text: string): string | null => {
  const lines = text.split('\n')
  const first = lines.find((line) => line.trim() !== '') ?? ''
  const above = text.split(RULE)[0] ?? ''

  if (NOT_WORDS.test(first))
    return `description starts with "${first.trim().slice(0, 60)}", not with words about the task. ${DESCRIPTION_SHAPE}`
  if (LINK.test(above) || above.split('\n').some((line) => QUOTE.test(line)))
    return `description has a link or a quote above the line ---. ${DESCRIPTION_SHAPE}`

  return null
}

const refuse = (fault: string | null, where = '') => {
  if (fault !== null) throw new ArgumentError(where ? `${where}: ${fault}` : fault)
}

/**
 * Поля карточки: у новой - описание обязательно, у прежней проверяется только то, что меняют (current -
 * какой она лежит на доске): срок и «сделано» у карточки с длинным заголовком проходят.
 */
export const checkCardStyle = (fields: StyledFields, current: TrackerCard | null = null) => {
  const { title, subtitle, description } = fields

  if (title !== undefined && title !== current?.title)
    refuse(
      tooLong(
        'title',
        title,
        CARD_STYLE.title,
        'Say in short words what to do; the rest goes to the description.',
      ),
    )
  if (subtitle !== undefined && subtitle !== current?.subtitle)
    refuse(
      tooLong(
        'subtitle',
        subtitle,
        CARD_STYLE.subtitle,
        'One phrase: what is going on now or who it waits for.',
      ),
    )
  if (current === null && !description?.trim())
    refuse(`A new card needs a description. ${DESCRIPTION_SHAPE}`)
  if (description?.trim() && description !== current?.description)
    refuse(descriptionFault(description))
}

/** Подзадача - шаг одной строкой. */
export const checkSubtaskStyle = (fields: Partial<TrackerSubtaskFields>, where = '') => {
  if (fields.text !== undefined)
    refuse(
      tooLong(
        'text',
        fields.text,
        CARD_STYLE.subtask,
        'One step with a result in a short line; details go to the description of the card or a comment.',
      ),
      where,
    )
}

/** Комментарий и пояснение решения - одна мысль; строки цитаты («>») в счёт своих слов не идут. */
export const checkCommentStyle = (text: string) => {
  const own = text.split('\n').filter((line) => !QUOTE.test(line))

  refuse(
    tooLong(
      'text (without quotes)',
      own.join('\n'),
      CARD_STYLE.comment,
      'One comment is one thought: split it into several. What is left to do or waited for is a subtask (tracker_subtasks), a long log or draft goes as a file.',
    ),
  )
  refuse(
    tooLong(
      'text',
      text,
      CARD_STYLE.quoted,
      'Quote only what matters, attach the rest as a file (files).',
    ),
  )
  if (own.filter((line) => HEADING.test(line)).length > 1)
    refuse(
      'text has several headings: it is a report, not one thought. Make each of them its own comment; what is left to do is a subtask (tracker_subtasks).',
    )
}
