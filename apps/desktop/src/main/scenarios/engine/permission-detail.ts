import { ASK_TEXT_MAX } from '@shared/ask-text'

import type { CardAsk } from './run-mail'

const CUT_NOTE = '\n… [cut here: the whole call is in the run]'

/** Главное поле вызова - первой строкой и без имени: команда, файл, адрес, образец поиска. */
const HEAD_FIELDS = ['command', 'file_path', 'notebook_path', 'url', 'pattern'] as const

/**
 * Поле вызова строкой. Значение в несколько строк - с отступом под именем: иначе строка «to: …»
 * внутри письма читалась бы соседним полем вызова.
 */
const fieldLine = ([name, value]: [string, unknown]): string => {
  const said = typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? '')

  return said.includes('\n') ? `${name}:\n  ${said.replaceAll('\n', '\n  ')}` : `${name}: ${said}`
}

/**
 * Что именно просит прогон - весь вызов, а не его первая строка: «да» разрешает и вторую строку
 * команды, и текст письма, и содержимое файла. Описание модели не повторяется, если оно уже стоит
 * сутью уведомления. Длиннее ASK_TEXT_MAX (запись огромного файла) - началом, с пометкой в тексте и
 * флагом `detailCut`: человек видит, что это не всё, и всё равно решает сам (ADR 0307).
 */
export const permissionDetail = (ask: CardAsk): { detail: string; detailCut: boolean } => {
  const { input } = ask
  const head = HEAD_FIELDS.find((name) => typeof input[name] === 'string' && input[name] !== '')
  const rest = Object.entries(input).filter(
    ([name, value]) => name !== head && !(name === 'description' && value === ask.description),
  )
  const whole = [head ? String(input[head]) : '', rest.map(fieldLine).join('\n')]
    .filter(Boolean)
    .join('\n\n')

  return whole.length > ASK_TEXT_MAX
    ? { detail: `${whole.slice(0, ASK_TEXT_MAX)}${CUT_NOTE}`, detailCut: true }
    : { detail: whole, detailCut: false }
}
