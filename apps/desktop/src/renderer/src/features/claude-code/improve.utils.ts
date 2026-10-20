import type { DraftChip, DraftToken, ImproveRequest } from '@shared/claude-draft'

import { chipLabel } from './chips.utils'
import { IMPROVE_ATTEMPTS_KEPT } from './improve.constants'
import type { ImproveChain, ImproveDraft } from './improve.types'

/**
 * Черновик - переписчику и обратно (как в ACC). Поле - не строка: в нём живые вложения,
 * и переписчик, увидевший строку, вернул бы подписи вместо чипов. Поэтому чипы едут
 * маркерами [[1]], [[2]] с пояснением, что за каждым, и ответ читается по тому же списку.
 */

const marker = (index: number) => `[[${index + 1}]]`

const MARKERS = /\[\[(\d+)\]\]/g

/** Что переписчику говорится о маркере: достаточно, чтобы поставить его на место. */
const detail = (chip: DraftChip): string => {
  switch (chip.kind) {
    case 'file':
      return `the file ${chip.value}`
    case 'dir':
      return `the folder ${chip.value}`
    // Подпись с экрана: два скриншота подряд различает только она.
    case 'img':
      return chip.value || 'an image pasted from the clipboard'
    case 'cmd':
      return `the command /${chip.value}`
    case 'ref':
      return chip.range ? `lines ${chip.range} of ${chip.value}` : `a piece of ${chip.value}`
    // Текст цитаты и вставки не едет: он бывает целым файлом и не помогает поставить маркер.
    case 'quote':
      return `a quote from the conversation - ${chipLabel(chip)}`
    case 'paste':
      return `a pasted block of text - ${chipLabel(chip)}`
  }
}

/**
 * Поле глазами переписчика; null - переписывать нечего (пусто или одни вложения). Команда
 * в начале не переписывается: она говорит, куда идёт сообщение, и возвращается как была.
 */
export const improveRequest = (tokens: readonly DraftToken[]): ImproveDraft | null => {
  const first = tokens[0]
  const command = first?.kind === 'chip' && first.chip.kind === 'cmd' ? first.chip : null
  const chips: DraftChip[] = []
  let draft = ''

  for (const token of command ? tokens.slice(1) : tokens) {
    if (token.kind === 'text') {
      draft += token.value
      continue
    }

    chips.push(token.chip)
    draft += marker(chips.length - 1)
  }

  if (draft.replace(MARKERS, ' ').trim() === '') return null

  return {
    draft: draft.trim(),
    attachments: chips.map((chip, index) => `${marker(index)} - ${detail(chip)}`),
    chips,
    command,
  }
}

/** Ограждение и кавычки вокруг всего ответа - прочь: иначе уедут модели символами. */
const unwrap = (answer: string): string => {
  let text = answer.trim()
  const fenced = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(text)

  if (fenced?.[1] !== undefined) text = fenced[1].trim()

  const quoted = /^"([\s\S]*)"$/.exec(text)

  if (quoted?.[1] !== undefined && !quoted[1].includes('"')) text = quoted[1].trim()

  return text
}

/**
 * Ответ снова кусками поля; null - пусто. Каждое вложение возвращается ровно один раз:
 * потерянный маркер - чип в конец, повторённый - один раз, выдуманный номер - прочь.
 */
export const improveResult = (request: ImproveDraft, answer: string): DraftToken[] | null => {
  const text = unwrap(answer)

  if (!text) return null

  const tokens: DraftToken[] = []
  const used = new Set<number>()
  const addText = (value: string) => {
    const last = tokens.at(-1)

    if (!value) return
    if (last?.kind === 'text')
      tokens[tokens.length - 1] = { kind: 'text', value: last.value + value }
    else tokens.push({ kind: 'text', value })
  }
  let cursor = 0

  for (const match of text.matchAll(MARKERS)) {
    const index = Number(match[1]) - 1
    const chip = request.chips[index]

    addText(text.slice(cursor, match.index))
    cursor = match.index + match[0].length

    if (chip === undefined || used.has(index)) continue

    used.add(index)
    tokens.push({ kind: 'chip', chip })
  }

  addText(text.slice(cursor))

  for (const chip of request.chips.filter((_, index) => !used.has(index))) {
    const last = tokens.at(-1)

    if (last?.kind === 'chip' || (last?.kind === 'text' && !/\s$/.test(last.value))) addText(' ')

    tokens.push({ kind: 'chip', chip })
  }

  if (tokens.at(-1)?.kind === 'chip') addText(' ')

  return request.command
    ? [{ kind: 'chip', chip: request.command }, { kind: 'text', value: ' ' }, ...tokens]
    : tokens
}

/** Запрос в главный процесс: черновик, пояснения маркеров и отвергнутые варианты. */
export const improvePayload = (chain: ImproveChain): ImproveRequest => ({
  draft: chain.source.draft,
  attachments: chain.source.attachments,
  rejected: chain.attempts.slice(-IMPROVE_ATTEMPTS_KEPT),
})

/**
 * Нажатие кнопки. Второе нажатие переписывает исходник, а не свой ответ (иначе каждый
 * проход уводит дальше), и уносит отвергнутые варианты; возврат ведёт к написанному
 * руками, сколько бы вариантов ни стояло между.
 */
export const improveStarted = (
  held: ImproveChain | undefined,
  request: ImproveDraft,
  field: DraftToken[],
): ImproveChain => ({
  source: held?.source ?? request,
  attempts: held?.attempts ?? [],
  before: held?.before ?? field,
  applied: held?.applied ?? false,
})

/** Вариант встал в поле: он среди увиденных, и есть дорога назад. */
export const improveLanded = (held: ImproveChain, answer: string): ImproveChain => ({
  ...held,
  attempts: [...held.attempts, answer].slice(-IMPROVE_ATTEMPTS_KEPT),
  applied: true,
})

/** Вернули свои слова: отвергнутое помнится - следующее нажатие зайдёт с другой стороны. */
export const improveTakenBack = (held: ImproveChain): ImproveChain => ({ ...held, applied: false })

const sameDraft = (one: readonly DraftToken[], other: readonly DraftToken[]): boolean =>
  one === other ||
  (one.length === other.length &&
    one.every((token, index) => {
      const against = other[index]

      if (token.kind === 'text') return against?.kind === 'text' && against.value === token.value

      return against?.kind === 'chip' && against.chip === token.chip
    }))

/** Шаг по своей истории отмен: цепочка стоит, меняется только, что на экране. */
export const improveShown = (held: ImproveChain, field: readonly DraftToken[]): ImproveChain => {
  const applied = !sameDraft(field, held.before)

  return applied === held.applied ? held : { ...held, applied }
}
