import type { DraftChip } from './message-draft'
import type { TrackerCard, TrackerCardFields } from './tracker'
import { cardText } from './tracker-text'

/**
 * Ссылка на карточку трекера (ADR 0113): человек кладёт её в чат любого провайдера IDE, модель
 * читает карточку инструментом tracker_card. Путь ссылки повторяет имя инструмента - модель,
 * не видевшая пояснения сервера, свяжет их сама. id карточки - UUID, один на все машины
 * (синхронизация облаком), поэтому ссылка живёт и в чате другого проекта.
 */

/** Начало ссылки на карточку; за ним - id карточки. */
export const TRACKER_CARD_LINK = 'aw://tracker/card/'

export const cardLink = (cardId: string): string => `${TRACKER_CARD_LINK}${cardId}`

/** id карточки из ссылки или из самого id: модель передаёт то, что видела в сообщении. */
export const cardIdOf = (reference: string): string => {
  const trimmed = reference.trim()

  return trimmed.startsWith(TRACKER_CARD_LINK) ? trimmed.slice(TRACKER_CARD_LINK.length) : trimmed
}

/**
 * Номер карточки из ссылки на неё словами (ADR 0229): «#412» или «412», как человек пишет в чате;
 * null - это не номер (ссылка или id).
 */
export const cardNumberIn = (reference: string): number | null => {
  const match = /^#?(\d{1,9})$/.exec(reference.trim())
  const number = match ? Number(match[1]) : 0

  return number > 0 ? number : null
}

/** Номер перед заголовком - так карточку подписывают плитка, окно и чип: «#412 Заголовок». */
export const numberedTitle = (card: { title: string; number: number | null }): string =>
  card.number === null ? card.title : `#${card.number} ${card.title}`

type CardSource = Pick<TrackerCardFields, 'title' | 'subtitle' | 'description'> & {
  id: string
  number: number | null
  /** Сколько комментариев (ADR 0236): сам лог в чип не едет - его дочитывает tracker_card. */
  comments?: number | undefined
}

/** Что модель узнаёт о логе карточки из чипа: он есть, и где его прочесть. */
const logNote = (count: number): string =>
  `This card has ${count} ${count === 1 ? 'comment' : 'comments'} after the description - the log of the work on it: read them with tracker_card before you continue, and add news as a new comment (tracker_comment), not into the description.`

/**
 * Чип карточки для поля ввода: на чипе - номер и заголовок, модели - ссылка и текст карточки,
 * каким он был, когда чип положили. Текст едет сразу, чтобы «Implement» начинал работу без похода
 * за карточкой; ссылка - чтобы модель могла перечитать её и отметить сделанной. Номер - первым
 * словом заголовка (ADR 0229): человек потом пишет модели «#412», и модель знает, о чём речь. Лог
 * (ADR 0236) не едет - бывает длинным и с файлами; чип говорит, что он есть.
 */
export const cardChip = (card: CardSource): DraftChip => ({
  kind: 'card',
  value: card.id,
  text: [
    cardText({ ...card, title: numberedTitle(card) }),
    card.comments ? logNote(card.comments) : '',
  ]
    .filter(Boolean)
    .join('\n\n'),
})

/** Начало ссылки на группу (ADR 0230); за ним - id группы. Путь повторяет имя tracker_group. */
export const TRACKER_GROUP_LINK = 'aw://tracker/group/'

export const groupLink = (groupId: string): string => `${TRACKER_GROUP_LINK}${groupId}`

/** id группы из ссылки или из самого id. */
export const groupIdOf = (reference: string): string => {
  const trimmed = reference.trim()

  return trimmed.startsWith(TRACKER_GROUP_LINK) ? trimmed.slice(TRACKER_GROUP_LINK.length) : trimmed
}

/**
 * Что модель узнаёт о чипе группы первой строкой внутри тега: перетащенная шапка - ссылка на все
 * задачи группы разом, а не на одну из них. Слова - в самом сообщении: их видит любой провайдер, и
 * с выключенным коннектором IDE тоже.
 */
export const GROUP_REFERENCE_NOTE =
  'A whole group (column) of the tracker board: this reference means all of its tasks together, in board order, not one of them. A task in full: tracker_card with its link; the group anew: tracker_group with the group link.'

type GroupTask = Pick<TrackerCard, 'id' | 'number' | 'title' | 'done' | 'doing' | 'blockers'>

/** Состояние задачи словами для модели: сделана, ждёт кого-то, в работе или к работе. */
const taskState = (card: GroupTask): string => {
  const waits = card.blockers.filter((one) => !one.done)

  if (card.done) return 'done'
  if (waits.length > 0) return `waits for ${waits.map((one) => numberedTitle(one)).join('; ')}`

  return card.doing ? 'in progress' : 'to do'
}

/**
 * Чип группы для поля ввода (ADR 0230): на чипе - заголовок группы и сколько в ней задач, модели -
 * ссылка на группу и задачи по порядку доски строками «#412 Заголовок - состояние - ссылка», как
 * они были, когда чип положили. Описания не едут: в группе их бывает на десятки тысяч знаков, а
 * нужную задачу модель дочитает по ссылке.
 */
export const groupChip = (group: { id: string; title: string; tasks: readonly GroupTask[] }) => {
  const count = group.tasks.length
  const head = `${group.title} · ${count} ${count === 1 ? 'task' : 'tasks'}`
  const lines = group.tasks.map(
    (card) => `${numberedTitle(card)} - ${taskState(card)} - ${cardLink(card.id)}`,
  )

  return { kind: 'group', value: group.id, text: [head, ...lines].join('\n') } satisfies DraftChip
}
