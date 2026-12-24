import { coverOf } from '@agentic-workstation/artifact-kit/schema/cover'
import type { ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import { plainText } from '@agentic-workstation/artifact-kit/schema/plain'

/** Содержание страницы на входе и на выходе службы: что от агента берём и что из страницы идёт в запись. */

/** Агент правит прочитанную страницу: то, что добавила IDE, он не пишет, а если вернул - не беда. */
export const strip = (page: unknown): unknown => {
  if (typeof page !== 'object' || page === null || Array.isArray(page)) return page
  const { assets: _assets, maps: _maps, ...rest } = page as Record<string, unknown>

  return rest
}

/**
 * Одно на все живые версии: агент мог прочитать страницу до отката и прислать картинку оттуда. Новая
 * версия важнее прежней.
 */
export const merged = <Value>(maps: readonly Record<string, Value>[]): Record<string, Value> =>
  Object.fromEntries(maps.flatMap((map) => Object.entries(map)))

/** Поля артефакта, которые берутся из самой страницы. */
export const headOf = (doc: ArtifactDoc) => ({
  title: plainText(doc.title),
  kind: doc.kind ?? 'report',
  cover: coverOf(doc),
})
