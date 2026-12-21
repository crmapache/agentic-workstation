import type { CardAsk } from '../scenarios/engine/run-mail'

/**
 * Самая длинная просьба, которую уведомление несёт целиком. Длиннее (запись большого файла) -
 * началом, с пометкой в тексте и флагом `detailCut`: вслепую её с телефона не разрешить.
 */
export const DETAIL_MAX = 8_000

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
 * сутью уведомления.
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

  return whole.length > DETAIL_MAX
    ? { detail: `${whole.slice(0, DETAIL_MAX)}${CUT_NOTE}`, detailCut: true }
    : { detail: whole, detailCut: false }
}
