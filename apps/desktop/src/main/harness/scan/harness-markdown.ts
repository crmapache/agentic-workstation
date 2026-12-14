import { parse } from 'yaml'

import { isRecord } from '@shared/records'

import { SECTIONS_MAX, CHARS_PER_TOKEN } from '../harness.constants'

/** Markdown с шапкой: поля шапки, тело и строка (с 1), с которой тело начинается. */
export type Markdown = { meta: Record<string, unknown>; body: string; bodyLine: number }

/** Раздел файла инструкций: заголовок, строка заголовка (с 1) и текст вместе с ним. */
export type Section = { title: string; line: number; text: string }

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

const FIELD = /^([\w-]+):[ \t]*(.*)$/

/**
 * Шапка построчно, как её читают сами CLI: `ключ: значение` с начала строки, `>` и `|` -
 * строки ниже с отступом, `- пункт` - список. Строгий YAML отказывает на описании с двоеточием
 * внутри («Use when: ...»), а Claude Code такой скилл читает - и мы должны.
 */
const lenientMeta = (head: string): Record<string, unknown> => {
  const meta: Record<string, unknown> = {}
  let key: string | null = null

  for (const line of head.split(/\r?\n/)) {
    const field = FIELD.exec(line)

    if (field?.[1]) {
      key = field[1]

      const value = (field[2] ?? '').trim()

      meta[key] = /^[>|][+-]?$/.test(value) ? '' : value.replace(/^(['"])(.*)\1$/, '$2')
      continue
    }

    const item = /^\s+-\s+(.*)$/.exec(line)?.[1]
    const current = key ? meta[key] : undefined

    if (key && item !== undefined && (current === '' || Array.isArray(current))) {
      const earlier: unknown[] = Array.isArray(current) ? current : []

      meta[key] = [...earlier, item.replace(/^(['"])(.*)\1$/, '$2')]
    } else if (key && /^\s+\S/.test(line) && typeof current === 'string') {
      meta[key] = `${current} ${line.trim()}`.trim()
    }
  }

  return meta
}

/** Шапка строгим YAML; не разобралась - null. */
const strictMeta = (head: string): unknown => {
  try {
    return parse(head) as unknown
  } catch {
    return null
  }
}

/**
 * Шапка YAML и тело. Строгий разбор не вышел - построчный (lenientMeta): поля читаются, как их
 * прочтёт сам провайдер, а скан не падает.
 */
export const markdownOf = (text: string): Markdown => {
  const match = FRONTMATTER.exec(text)

  if (!match) return { meta: {}, body: text, bodyLine: 1 }

  const head = match[1] ?? ''
  const meta = strictMeta(head)

  return {
    meta: isRecord(meta) ? meta : lenientMeta(head),
    body: text.slice(match[0].length),
    bodyLine: match[0].split('\n').length,
  }
}

/** Строковое поле шапки; число и логическое - строкой, остальное - пусто. */
export const metaText = (meta: Record<string, unknown>, key: string): string => {
  const value = meta[key]

  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)

  return ''
}

/** Список из шапки: массив YAML или строка через запятую (так пишут `paths` и `tools`). */
export const metaList = (meta: Record<string, unknown>, key: string): string[] => {
  const value = meta[key]
  const items = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : typeof value === 'string'
      ? value.split(',')
      : []

  return items.map((item) => item.trim()).filter(Boolean)
}

export const metaFlag = (meta: Record<string, unknown>, key: string): boolean | null => {
  const value = meta[key]

  if (typeof value === 'boolean') return value
  if (value === 'true' || value === 'false') return value === 'true'

  return null
}

/** Примерно токенов в тексте - для веса уровня в контексте. */
export const tokensOf = (text: string): number => Math.ceil(text.trim().length / CHARS_PER_TOKEN)

const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/
const FENCE = /^[ \t]*(```|~~~)/

type Heading = { depth: number; title: string; index: number }

/** Заголовки вне блоков кода: «# Пример» внутри ``` - не раздел. */
const headingsOf = (lines: readonly string[]): Heading[] => {
  const found: Heading[] = []
  let fence: string | null = null

  lines.forEach((line, index) => {
    const opening = FENCE.exec(line)?.[1]

    if (opening) {
      fence = fence === opening ? null : (fence ?? opening)

      return
    }

    const heading = fence ? null : HEADING.exec(line)

    if (heading?.[1] && heading[2]) {
      found.push({ depth: heading[1].length, title: heading[2].replace(/`/g, ''), index })
    }
  })

  return found
}

/**
 * Файл инструкций по разделам: глубина - самая крупная, где заголовков два и больше (один
 * «# Заметки проекта» сверху и под ним «## Команды», «## Правила» - режется по «##»). Текст до
 * первого раздела - своим разделом под заголовком файла. Разделов нет или их слишком много -
 * один раздел на весь файл: карточка на каждую мелочь ничего не напомнит.
 */
export const sectionsOf = (body: string, bodyLine: number, fileTitle: string): Section[] => {
  const lines = body.split(/\r?\n/)
  const headings = headingsOf(lines)
  const whole: Section[] = body.trim() ? [{ title: fileTitle, line: bodyLine, text: body }] : []
  const depth = [1, 2, 3, 4, 5, 6].find(
    (level) => headings.filter((heading) => heading.depth === level).length >= 2,
  )

  if (!depth) return whole

  const cuts = headings.filter((heading) => heading.depth <= depth)
  const firstCut = cuts.find((heading) => heading.depth === depth)

  if (!firstCut || cuts.length > SECTIONS_MAX) return whole

  const starts = cuts.filter((heading) => heading.index >= firstCut.index)
  const preamble = lines.slice(0, firstCut.index).join('\n')
  const preambleTitle = headings.find((heading) => heading.index < firstCut.index)?.title
  const sections: Section[] = preamble.trim()
    ? [{ title: preambleTitle ?? fileTitle, line: bodyLine, text: preamble }]
    : []

  starts.forEach((heading, at) => {
    const end = starts[at + 1]?.index ?? lines.length

    sections.push({
      title: heading.title,
      line: bodyLine + heading.index,
      text: lines.slice(heading.index, end).join('\n'),
    })
  })

  return sections
}

/**
 * Первая содержательная строка: описание элемента, пока ИИ не написал своё. Знаки разметки
 * (`**`, `__`, обратные кавычки) снимаются - на плитке они читались бы как текст.
 */
export const firstLineOf = (text: string): string => {
  const line = text
    .split(/\r?\n/)
    .map((part) => part.replace(/^[#>*\-\s]+/, '').trim())
    .find((part) => part.length > 0 && !part.startsWith('```') && part !== '---')

  return (line ?? '').replace(/\*\*|__|`/g, '').slice(0, 240)
}
