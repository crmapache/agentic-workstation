import type { TrackerOp, TrackerOpKind, TrackerSendRequest } from '@shared/tracker'

import { parseHours, parseTarget } from './scenarios-validate'
import { assertString } from './validate'

/**
 * Разбор правок трекера из окна: форма правки и типы id. Поля карточки (срок, приоритет,
 * сценарий) проверяет сама правка (tracker-fields.ts) - там же, где правки от модели.
 */

/**
 * Виды правок, которые окно может прислать: таблица по всем видам TrackerOp - новый вид не
 * соберётся, пока его не впишут сюда (так уже терялись «решить» и «открыть снова»).
 */
const OP_KINDS = {
  'list.create': true,
  'list.update': true,
  'list.move': true,
  'list.archive': true,
  'list.restore': true,
  'list.purge': true,
  'group.create': true,
  'group.update': true,
  'group.move': true,
  'group.sort': true,
  'group.delete': true,
  'card.create': true,
  'card.update': true,
  'card.move': true,
  'card.delete': true,
  'card.absorb': true,
  'subtask.create': true,
  'subtask.update': true,
  'subtask.move': true,
  'subtask.delete': true,
  'subtask.extract': true,
  'comment.create': true,
  'comment.update': true,
  'comment.delete': true,
  'comment.resolve': true,
  'comment.reopen': true,
  undelete: true,
} satisfies Record<TrackerOpKind, true>

/** Поля со строкой (id и шаблон листа): должны быть строкой, если есть. */
const ID_FIELDS = ['id', 'listId', 'groupId', 'cardId', 'intoId', 'template'] as const
/** Поля «место»: строка или null. */
const PLACE_FIELDS = ['beforeId'] as const
/** Поля текста: строка, если есть. */
const TEXT_FIELDS = ['title', 'subtitle', 'description', 'text'] as const
/** Поля со списком id: список строк, если есть. */
const ID_LISTS = ['ids', 'order', 'fileIds', 'removeFileIds'] as const
/** Правки, которым список обязателен: без него править нечего. */
const NEEDS_LIST: Partial<Record<TrackerOpKind, (typeof ID_LISTS)[number]>> = {
  undelete: 'ids',
  'group.sort': 'order',
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const parseTrackerOp = (value: unknown): TrackerOp => {
  if (!isObject(value) || !(typeof value.kind === 'string' && Object.hasOwn(OP_KINDS, value.kind)))
    throw new Error('Недопустимая правка трекера')

  for (const name of ID_FIELDS) {
    if (value[name] !== undefined) assertString(value[name], name)
  }

  for (const name of PLACE_FIELDS) {
    if (value[name] !== undefined && value[name] !== null) assertString(value[name], name)
  }

  for (const name of TEXT_FIELDS) {
    if (value[name] !== undefined) assertString(value[name], name)
  }

  if ((value.fields !== undefined || value.kind === 'subtask.update') && !isObject(value.fields))
    throw new Error('Поля карточки или подзадачи - не объект')

  // Пункт комментария (ADR 0237) открыт; колонка - сделанного (ADR 0289); закрыть карточку вместе с
  // подзадачами (ADR 0296): да или нет.
  for (const name of ['open', 'done', 'finish'] as const) {
    if (value[name] !== undefined && typeof value[name] !== 'boolean')
      throw new Error(`${name} - не да/нет`)
  }

  if (
    value.columns !== undefined &&
    !(Array.isArray(value.columns) && value.columns.every(isObject))
  )
    throw new Error('columns - не список колонок')

  // Подзадачи (ADR 0296): новой карточки и пачкой в готовую; поля каждой проверит правка.
  for (const name of ['subtasks', 'items'] as const) {
    const list = value[name]

    if (list === undefined && !(name === 'items' && value.kind === 'subtask.create')) continue
    if (!(Array.isArray(list) && list.every(isObject)))
      throw new Error(`${name} - не список подзадач`)
  }

  for (const name of ID_LISTS) {
    const list = value[name]

    if (list === undefined && NEEDS_LIST[value.kind as TrackerOpKind] !== name) continue
    if (!Array.isArray(list) || list.some((id) => typeof id !== 'string'))
      throw new Error(`${name} - не список строк`)
  }

  return value as TrackerOp
}

export const parseSendRequest = (value: unknown): TrackerSendRequest => {
  if (!isObject(value) || !isObject(value.source)) throw new Error('Что отправить - не указано')

  const { source } = value
  const target = parseTarget(value.target)
  const hours = value.hours === undefined ? null : parseHours(value.hours)

  if (source.kind === 'group') {
    assertString(source.groupId, 'groupId')

    return { source: { kind: 'group', groupId: source.groupId }, target, hours }
  }

  assertString(source.cardId, 'cardId')

  return { source: { kind: 'card', cardId: source.cardId }, target, hours }
}
