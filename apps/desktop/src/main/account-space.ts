import type { BigItem } from '@shared/account'

import type { ArtifactService } from './artifacts/artifact-service'
import type { TrackerBook } from './tracker/tracker-book'
import { sizeOf, isErased } from './tracker/tracker-file-parts'
import { cardNumberOf } from './tracker/tracker-numbers'
import { textOf, isAlive, numberOf } from './tracker/tracker-records'
import { TrackerTree } from './tracker/tracker-tree'

/** Мельче этого ради места не удаляют, а список стал бы нечитаемым. */
const BIG_BYTES = 100 * 1024
const BIG_MAX = 50

type Owners = { tracker: TrackerBook; artifacts: ArtifactService; now?: () => number }

/** Крупное в аккаунте (ADR 0277): страницы с версиями и файлы комментариев, тяжёлые сверху. */
export const bigItems = ({ tracker, artifacts }: Owners): BigItem[] => {
  const tree = new TrackerTree(tracker.records())
  const files = tracker
    .records()
    .filter((record) => record.kind === 'file' && isAlive(record) && !isErased(record))
    .map((record): BigItem => {
      const card = tree.ancestor(record.id, 'card')

      return {
        id: record.id,
        kind: 'file',
        title: textOf(record, 'name') || 'file',
        card: card && cardNumberOf(card),
        size: sizeOf(record),
        at: numberOf(tree.ancestor(record.id, 'comment') ?? record, 'createdAt') ?? 0,
        isPublic: false,
        isTrashed: false,
      }
    })
  const pages = artifacts
    .cards()
    .map(({ id, title, size, changedAt, access, trashedAt }): BigItem => ({
      id,
      kind: 'artifact',
      title,
      card: null,
      size,
      at: changedAt,
      isPublic: access === 'public',
      isTrashed: trashedAt !== null,
    }))

  return [...pages, ...files]
    .filter((item) => item.size >= BIG_BYTES)
    .sort((a, b) => b.size - a.size)
    .slice(0, BIG_MAX)
}

/**
 * Удалить навсегда, мимо 30 дней «Undo»: место нужно сейчас. Запись файла остаётся строкой комментария,
 * а байты его уходят отовсюду со следующей уборкой; у страниц такого срока нет и так.
 */
export const freeUp = (
  { tracker, artifacts, now = Date.now }: Owners,
  ids: readonly string[],
): void => {
  const pages = new Set(artifacts.cards().map((card) => card.id))
  const chosen = ids.filter((id) => pages.has(id))

  if (chosen.length > 0) artifacts.erase(chosen)
  for (const id of ids) {
    if (tracker.get(id)?.kind === 'file') tracker.write(id, { erasedAt: now() }, true)
  }
  tracker.commit()
}
