import { isRecord } from '@shared/records'
import type { TrackerSubtaskDraft, TrackerSubtaskFields } from '@shared/tracker-subtasks'
import { SUBTASK_LIMITS } from '@shared/tracker-subtasks'

import { stringArg, ArgumentError } from '../native-tools'
import { CARD_STYLE } from './tracker-card-style'
import { dueArg } from './tracker-due-arg'

/** Подзадачи словами модели (ADR 0296): поля одной и список новых. */

/** Поля подзадачи: только присланные; null или '' - снять день и «ждём». */
export const subtaskFieldsArg = (
  value: Record<string, unknown>,
  where: string,
): Partial<TrackerSubtaskFields> => {
  const { text, done, waits_for: waits } = value

  if (text !== undefined && typeof text !== 'string')
    throw new ArgumentError(`${where}.text must be a string`)
  if (done !== undefined && typeof done !== 'boolean')
    throw new ArgumentError(`${where}.done must be true or false`)
  if (waits !== undefined && waits !== null && typeof waits !== 'string')
    throw new ArgumentError(`${where}.waits_for says in short words who or what it waits for`)

  return {
    ...(text !== undefined && { text }),
    ...(done !== undefined && { done }),
    ...(waits !== undefined && { waits: waits ?? '' }),
    ...(value['due'] !== undefined && { due: dueArg(value['due']) }),
  }
}

/** Список аргумента; нет - пусто. */
export const listArg = (args: Record<string, unknown>, key: string): unknown[] => {
  const value = args[key]

  if (value === undefined) return []
  if (!Array.isArray(value)) throw new ArgumentError(`"${key}" is a list`)

  return value as unknown[]
}

/** Новая подзадача: строкой или { text, due, waits_for, done }. */
export const newSubtaskArg = (value: unknown, where: string): TrackerSubtaskDraft => {
  if (typeof value === 'string') return { text: value }
  if (!isRecord(value) || typeof value['text'] !== 'string')
    throw new ArgumentError(`${where} is a text or { text, due, waits_for, done }`)

  return { ...subtaskFieldsArg(value, where), text: value['text'] }
}

/** Подзадачи новой карточки (tracker_save_card, tracker_add_cards); нет - без них. */
export const newSubtasksArg = (args: Record<string, unknown>): TrackerSubtaskDraft[] =>
  listArg(args, 'subtasks').map((one, index) => newSubtaskArg(one, `subtasks[${index}]`))

/** Правка одной подзадачи по id: поля и место перед соседом (before_id; пустое - в конец). */
export const subtaskChangeArg = (value: unknown, where: string) => {
  if (!isRecord(value)) throw new ArgumentError(`${where} is { id, ... }`)

  const id = stringArg(value, 'id')

  if (!id) throw new ArgumentError(`${where}.id: the id of the subtask from tracker_card`)

  const before = value['before_id']

  if (before !== undefined && before !== null && typeof before !== 'string')
    throw new ArgumentError(`${where}.before_id: the subtask to stand before, empty - last`)

  if (before === id)
    throw new ArgumentError(`${where}.before_id is the subtask itself: give another one`)

  return {
    id,
    fields: subtaskFieldsArg(value, where),
    beforeId: before === undefined ? undefined : before || null,
  }
}

const TEXT = {
  type: 'string',
  description: `One step with a result in a short line, up to ${CARD_STYLE.subtask} characters: "Open the PR", "Merge it". Details go to the description of the card or a comment.`,
}

export const SUBTASK_FIELDS_SCHEMA = {
  text: TEXT,
  due: {
    type: 'string',
    description:
      'Its own day, YYYY-MM-DD or YYYY-MM-DD HH:MM: when to do it, for a waiting one - when to check. Without it the subtask goes by the due of the card. Empty clears it.',
  },
  waits_for: {
    type: 'string',
    description:
      'Who and what this step waits for, in short words ("review from Nathan"). Empty when it has come. The other subtasks can go on meanwhile.',
  },
  done: { type: 'boolean' },
}

/** Схема подзадач новой карточки. */
export const NEW_SUBTASKS_SCHEMA = {
  type: 'array',
  description: `New card only: its steps in order, up to ${SUBTASK_LIMITS.count}. Later they are changed one by one with tracker_subtasks.`,
  items: { type: 'object', properties: SUBTASK_FIELDS_SCHEMA, required: ['text'] },
}
