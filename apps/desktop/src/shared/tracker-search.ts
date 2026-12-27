import { foldWord } from './claude-search-words'

/**
 * Поиск по доске трекера (ADR 0264): номер карточки, слова заголовка, подзаголовка, описания и
 * комментариев. Ищет главный процесс (комментариев у окна нет), красит найденное окно - разбор
 * запроса и сравнение у них одни. Сравнение - в свёрнутом виде (`foldWord`): строчные, без акцентов,
 * ё как е; слово запроса - любой кусок текста, поэтому «банк» находит «банков».
 */

/** Слово запроса: text - что искать в тексте (null - только номер), digits - номер или его начало. */
export type TrackerSearchWord = { text: string | null; digits: string | null }

/** Место в тексте: с какого символа и сколько. */
export type TrackerTextRange = { start: number; length: number }

/** Кусок текста карточки, где нашлось то, чего нет в её заголовке. */
export type TrackerSnippet = {
  place: 'subtitle' | 'obstacle' | 'subtask' | 'description' | 'comment'
  text: string
}

export type TrackerHit = { cardId: string; snippet: TrackerSnippet | null }

/** Найденное, лучшее сверху: не больше TRACKER_HITS_LIMIT; total - сколько подошло всего. */
export type TrackerSearchResult = { hits: TrackerHit[]; total: number }

export const TRACKER_HITS_LIMIT = 50

/** Длиннее - уже не запрос, а вставленный текст: лишнее не ищется. */
export const TRACKER_QUERY_MAX = 200

const NUMBER = /^#?(\d{1,9})$/

/**
 * Слова запроса. «412» - и номер, и цифры в тексте; «#412» - только номер; одна решётка - человек ещё
 * набирает номер, искать нечего.
 */
export const searchWords = (query: string): TrackerSearchWord[] =>
  query
    .slice(0, TRACKER_QUERY_MAX)
    .split(/\s+/)
    .filter((word) => word !== '' && word !== '#')
    .map((word) => {
      const digits = NUMBER.exec(word)?.[1] ?? null

      return { text: digits && word.startsWith('#') ? null : foldWord(word), digits }
    })

/** Свёрнутый текст и откуда в исходном взят каждый его знак: сворачивание меняет длину. */
const foldWithPlaces = (text: string) => {
  const places: number[] = []
  let folded = ''
  let index = 0

  for (const char of text) {
    const one = foldWord(char)

    for (let unit = 0; unit < one.length; unit += 1) places.push(index)

    folded += one
    index += char.length
  }

  places.push(text.length)

  return { folded, places }
}

/** Где в тексте стоят слова запроса - что красить и вокруг чего резать кусок. */
export const wordRanges = (
  text: string,
  words: readonly TrackerSearchWord[],
): TrackerTextRange[] => {
  const { folded, places } = foldWithPlaces(text)
  const ranges: TrackerTextRange[] = []

  for (const { text: word } of words) {
    if (!word) continue

    for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + word.length)) {
      const start = places[at] ?? 0

      ranges.push({ start, length: (places[at + word.length] ?? text.length) - start })
    }
  }

  return ranges.sort((a, b) => a.start - b.start)
}

/** Начинается ли номер карточки с набранных цифр. */
export const matchesNumber = (number: number | null, word: TrackerSearchWord): boolean =>
  number !== null && word.digits !== null && String(number).startsWith(word.digits)

/** Что красить в подписи «#412 Заголовок» (`numberedTitle`): начало номера и слова заголовка. */
export const titleRanges = (
  card: { title: string; number: number | null },
  words: readonly TrackerSearchWord[],
): TrackerTextRange[] => {
  const shift = card.number === null ? 0 : `#${card.number} `.length
  const number = words
    .filter((word) => matchesNumber(card.number, word))
    .map((word) => ({ start: 0, length: 1 + (word.digits?.length ?? 0) }))
  const title = wordRanges(card.title, words).map((range) => ({
    ...range,
    start: range.start + shift,
  }))

  return [...number, ...title]
}
