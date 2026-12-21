import { structuredPatch } from 'diff'

import type { GitDiffWire, DiffLineWire } from '@agentic-workstation/remote-protocol/git-wire-types'

import type { Redact } from './fit'
import { asIs, sizeOf, redactStrings } from './fit'

/** Строк неизменённого вокруг правки - как у разницы окна и `git diff`. */
export const DIFF_CONTEXT = 3

/**
 * Строка длиннее этого (сжатый скрипт, строка данных) режется: экран телефона её всё равно не
 * покажет, а одна такая вытеснила бы из кадра всю разницу. Об урезании говорит cut.
 */
export const LINE_ON_PHONE = 1_000

const NO_NEWLINE = '\\'

const KINDS: Readonly<Record<string, DiffLineWire['kind']>> = { '+': 'add', '-': 'del', ' ': 'ctx' }

const GAP: DiffLineWire = { kind: 'gap', old: null, new: null, text: '' }

/**
 * Предел работы над разницей: считает её главный процесс, и файл, переписанный целиком в тысячах
 * мест, не должен держать IDE. Не уложились - разницы нет, телефон говорит «слишком большой».
 */
export const DIFF_TIMEOUT_MS = 500
export const DIFF_MAX_EDITS = 20_000

/**
 * Строки разницы двух текстов: куски правок с контекстом, между кусками - пропуск (gap), номера
 * строк каждой стороны. Пометку git «нет перевода строки» телефону не шлём: это не строка файла.
 * null - не уложились в предел работы.
 */
export const diffLines = (before: string, after: string): DiffLineWire[] | null => {
  const patch = structuredPatch('a', 'b', before, after, '', '', {
    context: DIFF_CONTEXT,
    timeout: DIFF_TIMEOUT_MS,
    maxEditLength: DIFF_MAX_EDITS,
  })

  if (!patch) return null

  const lines: DiffLineWire[] = []
  let oldEnd = 1

  for (const hunk of patch.hunks) {
    if (hunk.oldStart > oldEnd) lines.push(GAP)

    let old = hunk.oldStart
    let next = hunk.newStart

    for (const raw of hunk.lines) {
      const kind = KINDS[raw[0] ?? '']

      if (!kind || raw.startsWith(NO_NEWLINE)) continue

      lines.push({
        kind,
        old: kind === 'add' ? null : old,
        new: kind === 'del' ? null : next,
        text: raw.slice(1),
      })

      if (kind !== 'add') old += 1
      if (kind !== 'del') next += 1
    }

    oldEnd = old
  }

  return lines
}

/**
 * Разница в кадр: строки без папок машины, длинные - началом; не влезло - показано начало, cut.
 * Строки не дробятся по середине куска молча: отпадают последние целиком.
 */
export const fitDiff = (diff: GitDiffWire, budget: number, redact: Redact = asIs): GitDiffWire => {
  let cut = diff.cut
  const lines = diff.lines.map((line) => {
    if (line.text.length <= LINE_ON_PHONE) return line

    cut = true

    return { ...line, text: line.text.slice(0, LINE_ON_PHONE) }
  })
  const clean = redactStrings({ ...diff, lines, cut }, redact) as GitDiffWire
  const kept: DiffLineWire[] = []
  // Строки складываются по одной, с запятой между ними: мерить весь ответ на каждую - квадрат.
  let used = sizeOf({ ...clean, lines: [], cut: true })

  for (const line of clean.lines) {
    used += sizeOf(line) + 1

    if (used > budget) break

    kept.push(line)
  }

  return { ...clean, lines: kept, cut: clean.cut || kept.length < clean.lines.length }
}
