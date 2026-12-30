/**
 * Номера карточек трекера в тексте чата (ADR 0313): «#702» - ссылка на карточку, если такая есть на
 * доске проекта. Одно правило у окна и телефона; какие номера есть на доске, говорит сторона.
 *
 * Тем же знаком пишут пул-реквесты и сборки, и их номера у проекта пересекаются с номерами карточек.
 * Поэтому номер, который сообщение хоть раз называет пул-реквестом (словом или ссылкой на него), во всём
 * сообщении не карточка.
 */

/** Кусок текста: как есть или номер карточки. Склеив text всех кусков, получим исходник. */
export type CardNumberPiece =
  { kind: 'text'; text: string } | { kind: 'card'; text: string; number: number }

/** «#702» отдельным словом: не часть адреса, имени (`C#7`), сущности HTML и не «#007». */
const CARD_NUMBER = /(?<![\p{L}\p{N}_#/&])#([1-9]\d{0,8})(?![\p{L}\p{N}_])/gu

/** Чем номер называют, когда он не карточка: пул-реквест, issue, сборка CI. */
const FOREIGN_WORD =
  '(?:PRs?|pull[ -]requests?|пул+[ -]?реквест\\p{L}*|MRs?|merge[ -]requests?|issues?|ишью|builds?|сборк\\p{L}*)'

/**
 * Разметка между словом и номером: «**PR** #663», «PR [#663](…)», «PR: #488». Скобки «(» здесь нет: «открыть
 * PR (#599)» - это работа по карточке, номер которой стоит в скобках.
 */
const MARKS = '[\\s*_:№[]{1,4}'

/** Номера через запятую, «и», дефис: «PR #660, #663 и #665» - все три пул-реквесты. */
const FOREIGN_NUMBERS = new RegExp(
  `(?<![\\p{L}\\p{N}_])${FOREIGN_WORD}${MARKS}(#\\d+(?:\\s*(?:,|/|\\+|-|–|и|and)\\s*(?:(?:и|and)\\s+)?#\\d+)*)`,
  'giu',
)

/** Страница пул-реквеста, merge request или issue: GitHub, GitLab, Bitbucket. */
const FOREIGN_PAGE = /\/(?:pull|pulls|pull-requests|merge_requests|issues)\/(\d+)/g

/** Номер на самом конце текста: пока ответ печатается, за ним могут прийти ещё цифры. */
const LAST_NUMBER = /#(\d+)$/

/**
 * Номера сообщения, которые не карточки. isGrowing - сообщение ещё печатается: номер на его конце
 * может оказаться другим («#70» станет «#702»), и ссылкой он встаёт, когда допечатан. Уже
 * названный выше ждать не заставляет: он на экране ссылкой и гаснуть ему незачем.
 */
export const foreignNumbers = (message: string, isGrowing = false): ReadonlySet<number> => {
  const numbers = new Set<number>()

  for (const [, list = ''] of message.matchAll(FOREIGN_NUMBERS)) {
    for (const [digits] of list.matchAll(/\d+/g)) numbers.add(Number(digits))
  }

  for (const [, digits] of message.matchAll(FOREIGN_PAGE)) numbers.add(Number(digits))

  const last = isGrowing ? LAST_NUMBER.exec(message) : null

  if (last) {
    const above = message.slice(0, last.index).matchAll(CARD_NUMBER)

    if (![...above].some(([, digits]) => digits === last[1])) numbers.add(Number(last[1]))
  }

  return numbers
}

/** Есть ли в тексте что искать: спрашивать доску ради строки без номеров незачем. */
export const hasCardNumber = (text: string): boolean => text.search(CARD_NUMBER) >= 0

/** Текст на куски; карточка ли номер, решает isCard (доска стороны и foreignNumbers сообщения). */
export const splitCardNumbers = (
  text: string,
  isCard: (number: number) => boolean,
): CardNumberPiece[] => {
  const pieces: CardNumberPiece[] = []
  let last = 0

  for (const match of text.matchAll(CARD_NUMBER)) {
    const number = Number(match[1])

    if (!isCard(number)) continue
    if (match.index > last) pieces.push({ kind: 'text', text: text.slice(last, match.index) })

    pieces.push({ kind: 'card', text: match[0], number })
    last = match.index + match[0].length
  }

  if (last < text.length) pieces.push({ kind: 'text', text: text.slice(last) })

  return pieces
}
