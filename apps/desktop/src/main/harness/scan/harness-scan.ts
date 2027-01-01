import type { ProviderId } from '@shared/providers'

import type { FoundItem, WatchSpec, ScanContext, HarnessSource } from './found-item'
import { hashOf } from './harness-files'
import { projectOnlyItems } from './project-only'

/** Элемент скана с постоянным id и списком провайдеров, которые читают тот же файл. */
export type ScannedItem = FoundItem & { id: string; sharedWith: ProviderId[] }

export type HarnessScan = { items: ScannedItem[]; watch: WatchSpec[] }

/**
 * Одноимённые одного провайдера: работает главный по его старшинству, остальные - «перекрыт»
 * с уровнем победителя. Выключенный не побеждает: работает следующий.
 */
export const applyRank = (items: FoundItem[], rank: HarnessSource['rank']): FoundItem[] => {
  if (!rank) return items

  const bySlot = new Map<string, { item: FoundItem; place: number }[]>()

  for (const item of items) {
    const place = item.slot && !item.inactive ? rank(item) : null

    if (item.slot && place !== null) {
      bySlot.set(item.slot, [...(bySlot.get(item.slot) ?? []), { item, place }])
    }
  }

  const losers = new Map<FoundItem, FoundItem>()

  for (const group of bySlot.values()) {
    const [winner, ...rest] = [...group].sort((a, b) => a.place - b.place)

    if (winner) for (const { item } of rest) losers.set(item, winner.item)
  }

  return items.map((item) => {
    const winner = losers.get(item)

    return winner ? { ...item, inactive: { reason: 'shadowed', by: winner.level } } : item
  })
}

/**
 * Ключ «тот же файл»: настоящий путь и строка раздела; у хука - его содержимое (Codex держит
 * копию хуков Claude в своём файле). Коннекторы и указания IDE - у всех по определению, им
 * пометка не нужна.
 */
const sameKey = (item: FoundItem): string | null => {
  if (item.kind === 'hook') return `hook|${item.hash}`
  if (item.level === 'ide' || item.kind === 'mcp' || !item.realFile) return null

  return `${item.kind}|${item.realFile}|${item.line ?? ''}`
}

/** id - из провайдера, уровня, вида, файла и имени; повтор в одном скане получает номер. */
const withIds = (items: readonly FoundItem[]): (FoundItem & { id: string })[] => {
  const seen = new Map<string, number>()

  return items.map((item) => {
    const base = hashOf(
      item.provider,
      item.level,
      item.kind,
      item.file ?? '',
      item.group ?? '',
      item.name,
    )
    const count = seen.get(base) ?? 0

    seen.set(base, count + 1)

    return { ...item, id: count ? `${base}-${count}` : base }
  })
}

const mergeWatch = (specs: readonly WatchSpec[]): WatchSpec[] => {
  const byDir = new Map<string, WatchSpec>()

  for (const spec of specs) {
    const key = `${spec.dir}|${spec.recursive}`
    const known = byDir.get(key)
    const names =
      known && known.names && spec.names ? [...new Set([...known.names, ...spec.names])] : undefined

    byDir.set(key, known ? { ...known, names } : spec)
  }

  return [...byDir.values()]
}

/**
 * Скан всех провайдеров (ADR 0185): каждый источник читает своё, сбой одного не роняет других.
 * Потом - старшинство одноимённых внутри провайдера и пометка общих файлов между провайдерами.
 */
export const scanHarness = async (
  sources: readonly HarnessSource[],
  context: ScanContext,
): Promise<HarnessScan> => {
  const lists = await Promise.all(
    sources.map(async (source) => {
      try {
        return applyRank(await projectOnlyItems(await source.scan(context), context), source.rank)
      } catch (error) {
        console.warn(`[harness] ${source.provider} was not scanned:`, error)

        return []
      }
    }),
  )
  const items = withIds(lists.flat())
  const readers = new Map<string, Set<ProviderId>>()

  for (const item of items) {
    const key = sameKey(item)

    if (key) readers.set(key, (readers.get(key) ?? new Set()).add(item.provider))
  }

  return {
    items: items.map((item) => {
      const key = sameKey(item)
      const others = key ? [...(readers.get(key) ?? [])].filter((one) => one !== item.provider) : []

      return { ...item, sharedWith: others }
    }),
    watch: mergeWatch(sources.flatMap((source) => source.watch(context))),
  }
}
