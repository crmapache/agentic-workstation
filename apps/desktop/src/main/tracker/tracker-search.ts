import { foldWord } from '@shared/claude-search-words'
import { dayTitle } from '@shared/tracker-days'
import type {
  TrackerHit,
  TrackerSnippet,
  TrackerSearchWord,
  TrackerSearchResult,
} from '@shared/tracker-search'
import { wordRanges, searchWords, matchesNumber, TRACKER_HITS_LIMIT } from '@shared/tracker-search'

import { resolutionOf } from './tracker-authors'
import { commentRecordsOf } from './tracker-comments-view'
import { templateOf } from './tracker-groups'
import { cardNumberOf } from './tracker-numbers'
import { obstaclesOf } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { flagOf, textOf, valueOf, numberOf } from './tracker-records'
import { subtasksOf } from './tracker-subtasks'
import type { Ranked, TrackerTree } from './tracker-tree'

/**
 * Поиск по доске (ADR 0264): каждое слово запроса должно найтись хоть где-то в карточке, и чем
 * заметнее место, тем карточка выше. Ищет прямо по записям: доска в памяти, и проход по ней
 * дешевле индекса, который пришлось бы держать в ногу с правками, облаком и ИИ.
 */

/** Насколько место важно: номер сильнее заголовка, заголовок - текста, текст - лога. */
const WEIGHT = {
  exactNumber: 1000,
  number: 500,
  titleStart: 100,
  title: 60,
  subtitle: 40,
  obstacle: 30,
  subtask: 30,
  description: 20,
  comment: 10,
  path: 5,
} as const

/** Весь запрос подряд в заголовке: выше заголовка с теми же словами вразброс. */
const PHRASE_BONUS = 100

/** Кусок вокруг находки: сколько знаков перед ней и сколько всего. */
const SNIPPET_BEFORE = 32
const SNIPPET_LENGTH = 200

/** Тексты карточки: сами и в свёрнутом виде для сравнения. */
type Text = { raw: string; folded: string }

type CardTexts = {
  record: TrackerRecord
  number: number | null
  title: Text
  subtitle: Text
  /** Обстоятельства, которых она ждёт (ADR 0274): «ответ Кори» помнят чаще заголовка. */
  obstacles: Text[]
  /** Подзадачи и чего они ждут (ADR 0296). */
  subtasks: Text[]
  description: Text
  /** Свежие первыми: из лога показывают последнее. */
  comments: Text[]
  /** Лист и колонка (или день) одной строкой: «done» находит карточки колонки, «dec 24» - дня. */
  path: string
}

const text = (raw: string): Text => ({ raw, folded: foldWord(raw) })

/** Комментарий, решение пункта и имена файлов - одним текстом: человек помнит слова, а не поле. */
const commentText = (tree: TrackerTree, record: TrackerRecord): string =>
  [
    textOf(record, 'text'),
    resolutionOf(valueOf(record, 'resolution'))?.text ?? '',
    ...tree.children(record.id, 'file').map((file) => textOf(file.record, 'name')),
  ]
    .filter(Boolean)
    .join(' ')

/** Карточки листа с названием места: колонки канбана или дня. */
const placedCards = (
  tree: TrackerTree,
  list: Ranked,
): { record: TrackerRecord; place: string }[] =>
  templateOf(list.record) === 'week'
    ? tree
        .children(list.id, 'card')
        .map(({ record }) => ({ record, place: dayTitle(tree.dateOf(record)) }))
    : tree
        .children(list.id, 'group')
        .flatMap((column) =>
          tree
            .tasks(column.id)
            .map(({ record }) => ({ record, place: textOf(column.record, 'title') })),
        )

/** Живые карточки доски проекта, кроме архивных, по порядку доски. */
const cardsOf = (tree: TrackerTree, spaceId: string): CardTexts[] =>
  tree
    .children(spaceId, 'project')
    .filter(({ record }) => numberOf(record, 'archivedAt') === null)
    .flatMap((list) =>
      placedCards(tree, list).map(({ record, place }) => ({
        record,
        number: cardNumberOf(record),
        title: text(textOf(record, 'title')),
        subtitle: text(textOf(record, 'subtitle')),
        obstacles: obstaclesOf(record).map((one) => text(one.text)),
        subtasks: subtasksOf(tree, record.id).map((one) =>
          text([one.text, one.waits].filter(Boolean).join(' - ')),
        ),
        description: text(textOf(record, 'description')),
        comments: commentRecordsOf(tree, record.id)
          .map((comment) => text(commentText(tree, comment)))
          .reverse(),
        path: foldWord(`${textOf(list.record, 'title')} ${place}`),
      })),
    )

const LETTER = /[\p{L}\p{N}]/u

/** Начинается ли с этого слова хоть одно слово текста: «лимит» в «Лимиты», а не в «безлимит». */
const startsWord = (folded: string, word: string): boolean => {
  for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) {
    if (at === 0 || !LETTER.test(folded.charAt(at - 1))) return true
  }

  return false
}

/** Лучшее место слова в карточке; 0 - слова в ней нет. */
const weightOf = (card: CardTexts, word: TrackerSearchWord): number => {
  if (matchesNumber(card.number, word))
    return String(card.number) === word.digits ? WEIGHT.exactNumber : WEIGHT.number

  const needle = word.text

  if (!needle) return 0
  if (card.title.folded.includes(needle))
    return startsWord(card.title.folded, needle) ? WEIGHT.titleStart : WEIGHT.title
  if (card.subtitle.folded.includes(needle)) return WEIGHT.subtitle
  if (card.obstacles.some((one) => one.folded.includes(needle))) return WEIGHT.obstacle
  if (card.subtasks.some((one) => one.folded.includes(needle))) return WEIGHT.subtask
  if (card.description.folded.includes(needle)) return WEIGHT.description
  if (card.comments.some((one) => one.folded.includes(needle))) return WEIGHT.comment

  return card.path.includes(needle) ? WEIGHT.path : 0
}

/** Счёт карточки: все слова запроса должны найтись; 0 - не подходит. */
const scoreOf = (card: CardTexts, words: readonly TrackerSearchWord[], phrase: string): number => {
  let score = 0

  for (const word of words) {
    const weight = weightOf(card, word)

    if (weight === 0) return 0

    score += weight
  }

  return words.length > 1 && card.title.folded.includes(phrase) ? score + PHRASE_BONUS : score
}

/** Текст вокруг первой находки одной строкой; обрыв - многоточием и по словам, где они есть. */
const cutAround = (raw: string, words: readonly TrackerSearchWord[]): string => {
  const line = raw.replace(/\s+/g, ' ').trim()
  const first = wordRanges(line, words)[0] ?? { start: 0, length: 0 }
  const near = Math.max(0, first.start - SNIPPET_BEFORE)
  const from = near === 0 ? 0 : Math.min(first.start, line.indexOf(' ', near) + 1 || near)
  const end = from + SNIPPET_LENGTH

  if (end >= line.length) return `${from > 0 ? '…' : ''}${line.slice(from)}`

  const space = line.lastIndexOf(' ', end)
  const to = space > first.start + first.length ? space : end

  return `${from > 0 ? '…' : ''}${line.slice(from, to)}…`
}

/**
 * Где нашлось то, чего нет в номере и заголовке: текст, в котором таких слов больше всего, при
 * равенстве - по порядку подзаголовок, обстоятельство, подзадача, описание, свежий комментарий. Всё видно в подписи карточки
 * или в её месте на доске - null.
 */
const snippetOf = (card: CardTexts, words: readonly TrackerSearchWord[]): TrackerSnippet | null => {
  const hidden = words.filter(
    (word) =>
      word.text && !matchesNumber(card.number, word) && !card.title.folded.includes(word.text),
  )
  const places: { place: TrackerSnippet['place']; one: Text }[] = [
    { place: 'subtitle', one: card.subtitle },
    ...card.obstacles.map((one) => ({ place: 'obstacle' as const, one })),
    ...card.subtasks.map((one) => ({ place: 'subtask' as const, one })),
    { place: 'description', one: card.description },
    ...card.comments.map((one) => ({ place: 'comment' as const, one })),
  ]
  let best: TrackerSnippet | null = null
  let most = 0

  for (const { place, one } of places) {
    const count = hidden.filter((word) => word.text && one.folded.includes(word.text)).length

    if (count <= most) continue

    most = count
    best = { place, text: one.raw }
  }

  return best && { ...best, text: cutAround(best.text, hidden) }
}

/**
 * Карточки доски по запросу, лучшие сверху; из равных - сначала несделанные, потом новые (номер
 * больше). Архивные листы не ищутся: их на доске нет.
 */
export const searchCards = (
  tree: TrackerTree,
  spaceId: string,
  query: string,
): TrackerSearchResult => {
  const words = searchWords(query)

  if (words.length === 0) return { hits: [], total: 0 }

  const phrase = foldWord(query.trim().replace(/\s+/g, ' '))
  const found = cardsOf(tree, spaceId)
    .map((card) => ({ card, score: scoreOf(card, words, phrase) }))
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(flagOf(a.card.record, 'done')) - Number(flagOf(b.card.record, 'done')) ||
        (b.card.number ?? 0) - (a.card.number ?? 0),
    )
  const hits: TrackerHit[] = found
    .slice(0, TRACKER_HITS_LIMIT)
    .map(({ card }) => ({ cardId: card.record.id, snippet: snippetOf(card, words) }))

  return { hits, total: found.length }
}
