import { expandAbbreviations, endsWithAbbreviation } from './abbreviations'

/**
 * Текст ответа для озвучки (spec, «Фильтр перед озвучкой»): поверх голосовой пометки IDE сама
 * убирает то, что вслух звучит мусором, - блоки кода, таблицы, ссылки, разметку Markdown, -
 * раскрывает сокращения и ставит конец фразы, где его нет (ADR 0141). В чате текст остаётся
 * полным.
 */

const FENCE = /^\s*(```|~~~)/

/** Ссылка Markdown - её подпись; голый адрес - ничего. */
const LINK = /!?\[([^\]]*)\]\([^)]*\)/g
/** Адрес без знака конца фразы за ним: точка после ссылки всё ещё кончает фразу. */
const URL = /\b(?:https?:\/\/|www\.)\S*[^\s.,!?;:)]/g

/** Короткий код в строке читается словом (`pnpm`), длинный или путь - выкидывается. */
const INLINE_CODE = /`([^`]*)`/g
const INLINE_SAYABLE = /^[\p{L}\p{N} ._-]{1,24}$/u

const HEADING = /^\s{0,3}#{1,6}\s+/
const QUOTE = /^\s*>\s?/
const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/
const EMPHASIS = /(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g
const TABLE_ROW = /^\s*\|.*\|\s*$/
const RULE = /^\s*(?:[-*_]\s*){3,}$/
/** Строка уже кончается знаком фразы (кавычка или скобка после него - тоже конец). */
const LINE_END = /[.!?…:;,]["»”'’)\]]*$/
/** Строка ведёт к следующей («Вот что сделал:»): что за ней - ещё не известно. */
const LEADS_ON = /:\s*$/

const inline = (line: string): string =>
  line
    .replace(LINK, '$1')
    .replace(URL, '')
    .replace(INLINE_CODE, (_, code: string) => (INLINE_SAYABLE.test(code) ? code : ''))
    .replace(EMPHASIS, '$2')
    .replace(/[*_`#|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:…])/g, '$1')
    .trim()

/**
 * Строка как фраза: заголовок, пункт списка и последняя строка без точки получают её. Flux без
 * знака в конце тянет интонацию дальше, будто фраза не кончилась (документация Deepgram:
 * «каждую фразу - точкой»).
 */
const asSentence = (line: string): string => (LINE_END.test(line) ? line : `${line}.`)

/**
 * Строки, которые стоит сказать: без кода, таблиц, линий и меток списка, со сказанными словами
 * вместо сокращений. Конец пункта списка без точки - тоже конец фразы: строки возвращаются по
 * одной и с точкой.
 */
export const speakableLines = (text: string): string[] => {
  const lines: string[] = []
  let inFence = false

  for (const raw of text.split('\n')) {
    if (FENCE.test(raw)) {
      inFence = !inFence
      continue
    }

    if (inFence || TABLE_ROW.test(raw) || RULE.test(raw)) continue

    const line = expandAbbreviations(
      inline(raw.replace(HEADING, '').replace(QUOTE, '').replace(BULLET, '')),
    )

    if (/[\p{L}\p{N}]/u.test(line)) lines.push(asSentence(line))
  }

  // За последним «Запусти так:» ничего не прозвучит (код и таблица выкинуты) - фраза кончается
  // точкой, а не тянущейся интонацией.
  const last = lines.at(-1)

  if (last && LEADS_ON.test(last)) lines[lines.length - 1] = last.replace(LEADS_ON, '.')

  return lines
}

/** Сколько знаков перед точкой хватает, чтобы узнать сокращение («напр» и буква до него). */
const ABBREVIATION_REACH = 8

/**
 * Конец ли фразы знак at: за ним пробел, и это не точка сокращения или инициала («т.» из «т. е.»,
 * «А. С. Пушкин»). «2.1» и «т.е.» без пробела не режут. Смотрит лишь несколько знаков назад:
 * поток зовёт это на каждый знак растущего ответа.
 */
const endsSentenceAt = (text: string, at: number, from: number): boolean =>
  /[.!?…]/.test(text[at] ?? '') &&
  /\s/.test(text[at + 1] ?? '') &&
  !(
    text[at] === '.' &&
    endsWithAbbreviation(text.slice(Math.max(from, at - ABBREVIATION_REACH), at))
  )

/** Фразы одной строки - по концам фраз. */
const sentencesOf = (line: string): string[] => {
  const sentences: string[] = []
  let start = 0

  for (let at = 0; at < line.length; at += 1) {
    if (!endsSentenceAt(line, at, start)) continue

    sentences.push(line.slice(start, at + 1))
    start = at + 1
  }

  sentences.push(line.slice(start))

  return sentences.map((sentence) => sentence.trim()).filter(Boolean)
}

/** Фразы для озвучки из готового куска текста. */
export const speakableSentences = (text: string): string[] =>
  speakableLines(text).flatMap(sentencesOf)

/**
 * Где кончается законченная часть текста, который ещё пишется: после последнего конца фразы
 * или строки вне незакрытого блока кода. Начатая фраза и начатый блок кода ждут. Строка с
 * двоеточием в конце ждёт следующей: если за ней только код, она скажется с точкой.
 */
export const settledEnd = (text: string): number => {
  let inFence = false
  let settled = 0
  let lineStart = 0

  for (let at = 0; at < text.length; at += 1) {
    const char = text[at]

    if (char === '\n') {
      const line = text.slice(lineStart, at)

      if (FENCE.test(line)) inFence = !inFence
      if (!inFence && !LEADS_ON.test(line)) settled = at + 1
      lineStart = at + 1
      continue
    }

    if (!inFence && endsSentenceAt(text, at, lineStart)) settled = at + 1
  }

  return settled
}
