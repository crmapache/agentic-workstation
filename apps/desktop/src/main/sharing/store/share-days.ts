import { localFormat } from '@shared/local-format'
import { isRecord } from '@shared/records'
import type { ShareUsage } from '@shared/sharing'
import { shiftDay } from '@shared/zone-time'

/** Расход одного дня: `ГГГГ-ММ-ДД` по местным часам хозяина. */
export type ShareDay = ShareUsage & { day: string }

export const NO_USAGE: ShareUsage = { turns: 0, tokens: 0 }

/** Окно «за 30 дней» - сегодня и 29 дней до него, как в статистике. */
const MONTH_DAYS = 30

const DAY = localFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })

const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/

/** День расхода по местным часам хозяина. */
export const dayOf = (at: number): string => DAY.format(at)

const sum = (one: ShareUsage, two: ShareUsage): ShareUsage => ({
  turns: one.turns + two.turns,
  tokens: one.tokens + two.tokens,
})

/** Дни окна, которое кончается сегодня. После перелёта на запад «завтра» уже бывает записано. */
const withinMonth = (days: readonly ShareDay[], today: string): ShareDay[] => {
  const first = shiftDay(today, 1 - MONTH_DAYS)

  return days.filter(({ day }) => day >= first)
}

export const usageOn = (days: readonly ShareDay[], day: string): ShareUsage => {
  const { turns, tokens } = days.find((one) => one.day === day) ?? NO_USAGE

  return { turns, tokens }
}

export const monthUsage = (days: readonly ShareDay[], today: string): ShareUsage =>
  withinMonth(days, today).reduce<ShareUsage>(sum, NO_USAGE)

/**
 * Дописать расход сегодняшнему дню; дни старше окна уходят. Поправка вниз к запросу, начатому
 * вчера, снимается со вчерашнего: сегодняшний счёт не уходит в минус, а месяц не обгоняет «всего».
 */
export const addSpent = (
  days: readonly ShareDay[],
  today: string,
  spent: ShareUsage,
): ShareDay[] => {
  const now = sum(usageOn(days, today), spent)
  const earlier = withinMonth(days, today).filter(({ day }) => day !== today)
  let excess = Math.max(0, -now.tokens)
  const settled = earlier.reduceRight<ShareDay[]>((kept, one) => {
    const taken = Math.min(excess, one.tokens)

    excess -= taken

    return [{ ...one, tokens: one.tokens - taken }, ...kept]
  }, [])

  return [...settled, { day: today, turns: now.turns, tokens: Math.max(0, now.tokens) }].sort(
    (one, two) => one.day.localeCompare(two.day),
  )
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0

export const parseUsage = (value: unknown): ShareUsage =>
  isRecord(value) ? { turns: count(value['turns']), tokens: count(value['tokens']) } : NO_USAGE

const parseDay = (value: unknown): ShareDay[] =>
  isRecord(value) && typeof value['day'] === 'string' && DAY_SHAPE.test(value['day'])
    ? [{ day: value['day'], ...parseUsage(value) }]
    : []

/**
 * Дни ключа из книги. До 2026-12-30 она помнила только последний день (`day`, `today`) и «всего»:
 * остаток ложится на день выпуска - ключам той поры от силы пара дней.
 */
export const parseDays = (key: Record<string, unknown>, createdAt: number): ShareDay[] => {
  if (Array.isArray(key['days'])) return key['days'].flatMap(parseDay)

  const last = parseUsage(key['today'])
  const total = parseUsage(key['total'])
  const issued = dayOf(createdAt)
  const before = {
    turns: Math.max(0, total.turns - last.turns),
    tokens: Math.max(0, total.tokens - last.tokens),
  }

  return key['day'] === issued
    ? [{ day: issued, ...sum(before, last) }]
    : [{ day: issued, ...before }, ...parseDay({ day: key['day'], ...last })]
}
