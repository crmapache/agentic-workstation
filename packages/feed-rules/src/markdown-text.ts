import type { Tokens } from 'marked'

import { readFence, isFenceLine } from './markdown-fences'

/** Языки забора, которыми пишут текст, а не код: такой блок переносит строки, как абзац. */
export const PROSE_LANGUAGES: ReadonlySet<string> = new Set([
  'text',
  'txt',
  'plain',
  'plaintext',
  'markdown',
  'md',
])

/**
 * Знаки кода: в тексте для копирования (письмо, сообщение) их почти нет, а в коде без языка
 * забора - на каждой строке. Скобок нет: в тексте они обычны, а код без `=`, `{` и `;` редок.
 */
export const CODE_MARKS = /[{}[\];=<>|&$\\`]/g

/** Доля знаков кода среди непробельных, выше которой блок без языка - код. */
export const CODE_MARKS_SHARE = 0.02

/**
 * Код и рисунки по строению, а не по знакам: отступ в начале строки, выравнивание пробелами
 * внутри строки (колонки), рамки псевдографикой. Перенос сломал бы и то, и другое.
 */
export const LAID_OUT_LINE = /^[ \t]|\S {2,}\S|\t|[─-╿]/

/** Язык подсветки из инфо-строки забора: её первое слово (`ts title="a.ts"` - `ts`). */
export const codeLanguage = (info: string | undefined): string => info?.trim().split(/\s/)[0] ?? ''

/**
 * Текст в заборе кода, а не код: письмо, сообщение или абзац, который модель дала скопировать.
 * Такой блок переносит длинные строки по словам и виден целиком, а код листается вбок: перенос
 * ломал бы его отступы и колонки (просьба владельца). Язык забора решает сразу (`text`, `md` -
 * текст, `ts`, `bash` - код); без языка - содержимое: ни отступов, ни колонок, ни рамок, а знаков
 * кода (`{};=<>|$`) - единицы на сотню.
 */
export const isProseBlock = (language: string, text: string): boolean => {
  const lang = language.toLowerCase()

  if (lang) return PROSE_LANGUAGES.has(lang)

  const lines = text.split('\n').filter((line) => line.trim() !== '')

  if (lines.length === 0 || lines.some((line) => LAID_OUT_LINE.test(line))) return false

  const marks = text.match(CODE_MARKS)?.length ?? 0
  const visible = text.replace(/\s/g, '').length

  return marks <= visible * CODE_MARKS_SHARE
}

/**
 * Номер пункта нумерованного списка - тот, что написан в исходнике у этого пункта, а не
 * порядковый: шаг называют по номеру («сделай шаг 3»), и перенумерация сломала бы ссылку на него.
 */
export const listItemNumber = (list: Tokens.List, item: Tokens.ListItem, index: number): string => {
  const written = /^\s*(\d{1,9})[.)]/.exec(item.raw)?.[1]
  const start = typeof list.start === 'number' ? list.start : 1

  return `${written === undefined ? start + index : Number(written)}.`
}

/**
 * Забор из тильд - его разбирает сам marked по CommonMark: закрывает такой же или длиннее.
 * Заборы из бэктиков - правило ACC лексера (`readFence`).
 */
const TILDE_FENCE = /^ {0,3}(~{3,})/

const closesTilde = (line: string, opened: string): boolean => {
  const fence = /^ {0,3}(~{3,})[ \t]*$/.exec(line)?.[1]

  return fence !== undefined && fence.length >= opened.length
}

/** Выделение внутри строки: звёздочки жирного и обратные кавычки кода. */
const plainLine = (line: string): string =>
  line.replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '$1').replace(/`([^`\n]+)`/g, '$1')

/**
 * Текст ответа или его блока (цитата) в буфер: блоки (списки, цитаты, код, таблицы)
 * остаются как написаны, а выделение внутри строки уходит - звёздочки жирного и обратные
 * кавычки кода в скопированном тексте ничего не выделяют и торчат мусором (ACC). Внутри
 * блоков кода не трогается ничего, и блок кода кончается там же, где его кончает разбор
 * (`lexMarkdown`): забор из бэктиков закрывает только голый забор той же длины.
 */
export const clipboardText = (markdown: string): string => {
  const lines = markdown.split('\n')
  const copied: string[] = []
  let tilde: string | null = null

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''

    if (tilde !== null) {
      if (closesTilde(line, tilde)) tilde = null

      copied.push(line)
      continue
    }

    if (isFenceLine(line)) {
      const block = readFence(lines.slice(index).join('\n'))
      const taken = block ? block.raw.split('\n').length : 1

      copied.push(...lines.slice(index, index + taken))
      index += taken - 1
      continue
    }

    tilde = TILDE_FENCE.exec(line)?.[1] ?? null
    copied.push(tilde === null ? plainLine(line) : line)
  }

  return copied.join('\n')
}
