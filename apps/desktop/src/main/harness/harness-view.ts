import type { HarnessCard, HarnessItem, HarnessPending, HarnessLanguage } from '@shared/harness'

import type { CardJob } from './cards/card-sync'
import type { ScannedItem } from './scan/harness-scan'

/** Что виду нужно от кэша карточек: карточка по ключу и последняя карточка элемента. */
export type CardLookup = {
  get: (key: string) => HarnessCard | null
  lastOf: (itemId: string, language: HarnessLanguage) => string | null
}

/** Элемент для окна: свежая карточка, прежняя (содержимое поменялось) или никакой. */
export const itemView = (
  item: ScannedItem,
  key: string,
  cards: CardLookup,
  language: HarnessLanguage,
): HarnessItem => {
  const fresh = cards.get(key)
  const lastKey = fresh ? null : cards.lastOf(item.id, language)
  const last = lastKey ? cards.get(lastKey) : null

  return {
    id: item.id,
    provider: item.provider,
    level: item.level,
    kind: item.kind,
    name: item.name,
    group: item.group,
    file: item.file,
    line: item.line,
    trigger: item.trigger,
    rawDescription: item.rawDescription,
    startTokens: item.startTokens,
    inactive: item.inactive,
    notes: item.notes,
    sharedWith: item.sharedWith,
    card: fresh ?? last,
    freshness: fresh ? 'fresh' : last ? 'changed' : 'new',
  }
}

/** Работа Sync и элементы, которым её карточка достанется. */
export type PendingJob = CardJob & { itemIds: string[]; changed: boolean }

/**
 * Что ждёт ИИ - по одной работе на ключ (ADR 0185): одинаковый текст у трёх провайдеров -
 * один вопрос. «Изменился» - если у кого-то из элементов ключа была прежняя карточка.
 */
export const pendingJobs = (
  items: readonly HarnessItem[],
  scanned: ReadonlyMap<string, ScannedItem>,
  keyOf: (item: ScannedItem) => string,
): PendingJob[] => {
  const jobs = new Map<string, PendingJob>()

  for (const item of items) {
    const source = scanned.get(item.id)

    if (item.freshness === 'fresh' || !source) continue

    const key = keyOf(source)
    const known = jobs.get(key)

    if (known) {
      known.itemIds.push(item.id)
      known.changed ||= item.freshness === 'changed'
    } else {
      jobs.set(key, {
        key,
        subject: source,
        itemIds: [item.id],
        changed: item.freshness === 'changed',
      })
    }
  }

  return [...jobs.values()]
}

export const pendingOf = (jobs: readonly PendingJob[]): HarnessPending => ({
  added: jobs.filter((job) => !job.changed).length,
  changed: jobs.filter((job) => job.changed).length,
})
