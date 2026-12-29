import { randomUUID } from 'node:crypto'

import type { InboxItem, InboxRating } from '@shared/inbox'
import { isRecord } from '@shared/records'

import { itemOf, isFromChat } from '../inbox-rules'
import type { JsonFile } from '../../storage/json-file'

/** Оценённое уведомление, каким его видел человек. */
export type RatedItem = InboxItem & { rating: InboxRating }

/**
 * Запись журнала: id - свой, а не уведомления: под одним id по ключу проходят разные показы, и у
 * каждого своя оценка. settled - ИИ уже поправил по ней уведомления: когда и что сделал.
 */
export type RatingEntry = {
  id: string
  item: RatedItem
  ratedAt: number
  settled: { at: number; how: string } | null
}

export type StoredRatings = { ratings: RatingEntry[] }

/** Больше не хранится: старые вкусы человека уходят первыми. */
export const RATINGS_KEPT = 500

/** Текст уведомления в журнале - началом: понять, о чём оно, а не хранить отчёты целиком. */
export const RATED_TEXT_MAX = 4_000

/** Что сделано по оценке - одной фразой. */
export const HOW_MAX = 300

const isRated = (item: InboxItem): item is RatedItem => item.rating !== null

const isSameShow = (left: InboxItem, right: InboxItem): boolean =>
  left.id === right.id && left.arrivedAt === right.arrivedAt

const entryOf = (raw: unknown): RatingEntry[] => {
  if (!isRecord(raw) || typeof raw['id'] !== 'string' || typeof raw['ratedAt'] !== 'number') {
    return []
  }

  const item = itemOf(raw['item'])
  const settled = raw['settled']

  if (!item || !isRated(item)) return []

  return [
    {
      id: raw['id'],
      item,
      ratedAt: raw['ratedAt'],
      settled:
        isRecord(settled) && typeof settled['at'] === 'number' && typeof settled['how'] === 'string'
          ? { at: settled['at'], how: settled['how'].slice(0, HOW_MAX) }
          : null,
    },
  ]
}

/**
 * Журнал оценок (ADR 0308), файлом `inbox-ratings.json` в userData, новые первыми. Отдельно от ленты:
 * закрытое в ней стирают кнопкой и забывают через месяц, а настраивать уведомления по оценкам
 * человек просит когда захочет. Поэтому запись несёт само уведомление, а не ссылку на него.
 */
export class RatingBook {
  private constructor(
    private readonly file: JsonFile<StoredRatings>,
    private entries: RatingEntry[],
  ) {}

  static async load(file: JsonFile<StoredRatings>): Promise<RatingBook> {
    const raw = await file.read()
    const list = isRecord(raw) && Array.isArray(raw['ratings']) ? raw['ratings'] : []

    return new RatingBook(file, list.flatMap(entryOf))
  }

  all(): readonly RatingEntry[] {
    return this.entries
  }

  /** Оценка поставлена, сменена или снята (rating null): у показа она одна, последняя. */
  note(item: InboxItem, now: number): void {
    const others = this.entries.filter((one) => !isSameShow(one.item, item))
    const entry: RatingEntry[] = isRated(item)
      ? [
          {
            id: randomUUID().slice(0, 8),
            item: {
              ...item,
              body: item.body.slice(0, RATED_TEXT_MAX),
              detail: item.detail.slice(0, RATED_TEXT_MAX),
            },
            ratedAt: now,
            settled: null,
          },
        ]
      : []

    this.replace([...entry, ...others].slice(0, RATINGS_KEPT))
  }

  /** Отметить разобранными; ответ - сколько отмечено. */
  settle(ids: readonly string[], how: string, now: number): number {
    const chosen = this.entries.filter((one) => ids.includes(one.id))

    if (chosen.length > 0) {
      const settled = { at: now, how: how.slice(0, HOW_MAX) }

      this.replace(this.entries.map((one) => (chosen.includes(one) ? { ...one, settled } : one)))
    }

    return chosen.length
  }

  forgetChat(chat: Parameters<typeof isFromChat>[1]): void {
    const kept = this.entries.filter((one) => !isFromChat(one.item, chat))

    if (kept.length < this.entries.length) this.replace(kept)
  }

  private replace(entries: RatingEntry[]) {
    this.entries = entries
    this.file
      .write({ ratings: entries })
      .catch((error: unknown) => console.warn('[inbox] оценки не записались:', error))
  }
}
