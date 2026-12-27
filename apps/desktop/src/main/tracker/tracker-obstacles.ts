import { randomUUID } from 'node:crypto'

import { isRecord } from '@shared/records'
import type { TrackerObstacle } from '@shared/tracker'

import type { TrackerRecord } from './tracker-records'

/**
 * Обстоятельства карточки (ADR 0274): чего она ждёт, кроме задач доски, - ответа человека, релиза,
 * доступа. Каждое - своё поле записи карточки (`obstacle:<id>`), а не общий список: записи сливаются
 * по полю, и отметка «случилось» на одном компьютере не спорит с новым обстоятельством на другом.
 * Снятое - поле с null: пустое место тоже правка, иначе старая копия вернула бы его.
 */

const FIELD = 'obstacle:'

/** Поле записи обстоятельства с этим id. */
export const obstacleField = (id: string): string => `${FIELD}${id}`

/** Обстоятельство в записи; at - когда появилось, по нему и порядок. */
type Stored = { text: string; done: boolean; at: number }

const storedOf = (value: unknown): Stored | null =>
  isRecord(value) && typeof value['text'] === 'string' && value['text']
    ? {
        text: value['text'],
        done: value['done'] === true,
        at: typeof value['at'] === 'number' ? value['at'] : 0,
      }
    : null

const entriesOf = (record: TrackerRecord): { id: string; stored: Stored }[] =>
  Object.entries(record.fields)
    .flatMap(([name, [value]]) => {
      const stored = name.startsWith(FIELD) ? storedOf(value) : null

      return stored ? [{ id: name.slice(FIELD.length), stored }] : []
    })
    .sort((a, b) => a.stored.at - b.stored.at || (a.id < b.id ? -1 : 1))

/** Обстоятельства карточки по порядку появления. */
export const obstaclesOf = (record: TrackerRecord): TrackerObstacle[] =>
  entriesOf(record).map(({ id, stored }) => ({ id, text: stored.text, done: stored.done }))

/**
 * Присланный список со своими id: без id обстоятельство узнаётся по тексту (так правит модель),
 * незнакомое - новое. record null - новая карточка.
 */
export const withObstacleIds = (
  record: TrackerRecord | null,
  list: readonly TrackerObstacle[],
): TrackerObstacle[] => {
  const known = record ? obstaclesOf(record) : []

  return list.map((one) => ({
    ...one,
    id: one.id || (known.find((old) => old.text === one.text)?.id ?? randomUUID()),
  }))
}

/**
 * Поля записи под список обстоятельств (withObstacleIds): своё поле каждому, снятым - null. Уже
 * стоящее остаётся на своём месте, новые встают за ним по порядку списка.
 */
export const obstacleFields = (
  record: TrackerRecord | null,
  list: readonly TrackerObstacle[],
  now: number,
): Record<string, Stored | null> => {
  const current = new Map((record ? entriesOf(record) : []).map(({ id, stored }) => [id, stored]))
  const fields: Record<string, Stored | null> = Object.fromEntries(
    [...current.keys()].map((id) => [obstacleField(id), null]),
  )

  list.forEach(({ id, text, done }, index) => {
    fields[obstacleField(id)] = { text, done, at: current.get(id)?.at ?? now + index }
  })

  return fields
}
