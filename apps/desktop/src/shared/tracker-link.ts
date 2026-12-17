import type { DraftChip } from './message-draft'
import type { TrackerCardFields } from './tracker'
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
}

/**
 * Чип карточки для поля ввода: на чипе - номер и заголовок, модели - ссылка и текст карточки,
 * каким он был, когда чип положили. Текст едет сразу, чтобы «Implement» начинал работу без похода
 * за карточкой; ссылка - чтобы модель могла перечитать её и отметить сделанной. Номер - первым
 * словом заголовка (ADR 0229): человек потом пишет модели «#412», и модель знает, о чём речь.
 */
export const cardChip = (card: CardSource): DraftChip => ({
  kind: 'card',
  value: card.id,
  text: cardText({ ...card, title: numberedTitle(card) }),
})
