import type { StatsCountField } from '@shared/claude-stats'
import { STATS_MAX_FIELDS, STATS_SUM_FIELDS } from '@shared/claude-stats'

import { MinuteSet } from './minute-set'

/**
 * День одного проекта в книге: только счётчики, суммы и отметки наибольшего - всё только
 * растёт. Любой диапазон вкладки - арифметика над днями, а ачивки - свёртка тех же дней:
 * ничего не хранится дважды.
 */
export type DayRecord = Record<StatsCountField, number> & {
  minutes: MinuteSet
  /** Вызовы инструментов по имени. */
  tools: Record<string, number>
  /** Ходы по семейству модели. */
  models: Record<string, number>
  /** Тронутые правками файлы - короткими хэшами: путь из книги не виден. */
  files: Set<string>
  /** Встроенные команды, которые звали за день. */
  slash: Set<string>
  /** Способы сказать спасибо: звезда на GitHub, рассказать другу. */
  thanksWays: Set<string>
  /** Кончившиеся пятичасовые окна - аккаунт, окно и сброс: каждое окно раз. */
  ranOutWindows: Set<string>
  cost: number
  updatedAt: number
}

const zeroCounts = (): Record<StatsCountField, number> => {
  const counts = {} as Record<StatsCountField, number>

  for (const field of [...STATS_SUM_FIELDS, ...STATS_MAX_FIELDS]) counts[field] = 0

  return counts
}

export const emptyDay = (): DayRecord => ({
  ...zeroCounts(),
  minutes: MinuteSet.empty(),
  tools: {},
  models: {},
  files: new Set(),
  slash: new Set(),
  thanksWays: new Set(),
  ranOutWindows: new Set(),
  cost: 0,
  updatedAt: 0,
})

/** Был ли день рабочим: без единой отметки - не день работы. */
export const isActiveDay = (day: DayRecord): boolean =>
  !day.minutes.isEmpty() || day.turns > 0 || day.prompts > 0

const addCounts = (left: Record<string, number>, right: Record<string, number>) => {
  const out = { ...left }

  for (const [name, count] of Object.entries(right)) out[name] = (out[name] ?? 0) + count

  return out
}

/**
 * Один день двух проектов вместе - день машины. Счётчики складываются, отметки берутся по
 * большему, а минуты объединяются: панель не открыта дважды в одну минуту, и сумма минут
 * превращала два часа в двух проектах сразу в четыре. Новая запись, а не одна из двух:
 * свёртку читают, и писать в книгу через неё нельзя.
 */
export const foldDays = (left: DayRecord, right: DayRecord): DayRecord => {
  const folded = emptyDay()

  for (const field of STATS_SUM_FIELDS) folded[field] = left[field] + right[field]
  for (const field of STATS_MAX_FIELDS) folded[field] = Math.max(left[field], right[field])

  folded.minutes = left.minutes.union(right.minutes)
  folded.tools = addCounts(left.tools, right.tools)
  folded.models = addCounts(left.models, right.models)
  folded.files = new Set([...left.files, ...right.files])
  folded.slash = new Set([...left.slash, ...right.slash])
  folded.thanksWays = new Set([...left.thanksWays, ...right.thanksWays])
  // Окно лимита - про аккаунт, а не проект: кончилось при трёх проектах - кончилось раз.
  folded.ranOutWindows = new Set([...left.ranOutWindows, ...right.ranOutWindows])
  folded.cost = left.cost + right.cost
  folded.updatedAt = Math.max(left.updatedAt, right.updatedAt)

  return folded
}

/** День в файл: нули и пустое не пишутся - старый файл без нового поля читается нулём. */
export const encodeDay = (day: DayRecord): Record<string, unknown> => {
  const out: Record<string, unknown> = {}
  const minutes = day.minutes.encode()

  if (minutes) out['minutes'] = minutes

  for (const field of [...STATS_SUM_FIELDS, ...STATS_MAX_FIELDS]) {
    if (day[field] !== 0) out[field] = day[field]
  }

  if (day.cost !== 0) out['cost'] = day.cost
  if (Object.keys(day.tools).length > 0) out['tools'] = day.tools
  if (Object.keys(day.models).length > 0) out['models'] = day.models
  if (day.files.size > 0) out['files'] = [...day.files]
  if (day.slash.size > 0) out['slash'] = [...day.slash]
  if (day.thanksWays.size > 0) out['thanksWays'] = [...day.thanksWays]
  if (day.ranOutWindows.size > 0) out['ranOutWindows'] = [...day.ranOutWindows]

  out['updatedAt'] = day.updatedAt

  return out
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const counts = (value: unknown): Record<string, number> => {
  if (typeof value !== 'object' || value === null) return {}

  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, number] => isNumber(entry[1])),
  )
}

const strings = (value: unknown): Set<string> =>
  new Set(Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [])

/**
 * День из файла. Битое поле - ноль, а не отказ всей книги. Подпись в угловых скобках
 * (`<synthetic>`) - не модель: так CLI подписывает свои ответы (прерванный ход, ошибка API).
 */
export const decodeDay = (value: unknown): DayRecord => {
  const record =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const day = emptyDay()

  for (const field of [...STATS_SUM_FIELDS, ...STATS_MAX_FIELDS]) {
    const number = record[field]

    if (isNumber(number) && number > 0) day[field] = number
  }

  day.minutes = MinuteSet.decode(typeof record['minutes'] === 'string' ? record['minutes'] : '')
  day.tools = counts(record['tools'])
  day.models = Object.fromEntries(
    Object.entries(counts(record['models'])).filter(([name]) => isRealModel(name)),
  )
  day.files = strings(record['files'])
  day.slash = strings(record['slash'])
  day.thanksWays = strings(record['thanksWays'])
  day.ranOutWindows = strings(record['ranOutWindows'])
  day.cost = isNumber(record['cost']) && record['cost'] > 0 ? record['cost'] : 0
  day.updatedAt = isNumber(record['updatedAt']) ? record['updatedAt'] : 0

  return day
}

/** Настоящая модель, а не метка CLI вроде `<synthetic>`. */
export const isRealModel = (model: string): boolean => model !== '' && !model.startsWith('<')
