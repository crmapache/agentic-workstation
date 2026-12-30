import { isCanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'
import type { CanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'
import { coverOf } from '@agentic-workstation/artifact-kit/schema/cover'
import type { ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import { plainText } from '@agentic-workstation/artifact-kit/schema/plain'

/** Содержание страницы на входе и на выходе службы: что от агента берём и что из страницы идёт в запись. */

/** Содержание версии: страница блоками или холст файлами (ADR 0315). Что из двух - говорит его kind. */
export type StoredDoc = ArtifactDoc | CanvasDoc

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

/**
 * Поля артефакта, которые берутся из самой страницы. Обложка холста - снимок файлом, а здесь одно название:
 * его покажет и прежняя IDE на втором компьютере.
 */
export const headOf = (doc: StoredDoc) => ({
  title: plainText(doc.title),
  kind: doc.kind ?? 'report',
  cover: isCanvasDoc(doc) ? { title: doc.title, blocks: [] } : coverOf(doc),
})
