import { CANVAS_KIND } from '@agentic-workstation/artifact-kit/canvas/plain'

import { textOf, isAlive } from '../cloud/record-fields'
import type { ArtifactBook } from './artifact-records'
import { artifactOf } from './artifact-records'
import { versionsOf, filesOfVersion } from './artifact-shelf'

/**
 * Сколько версий хранится: показанная здесь и та, что видят гости, остаются всегда, даже старее. Холст (ADR
 * 0315) правят чаще страницы - «чуть левее», «а давай как было», - а одинаковые файлы версий лежат один раз.
 */
const KEEP_VERSIONS = 10
const KEEP_CANVAS_VERSIONS = 30

/** Версии сверх потолка уходят, а с ними - файлы, на которые больше никто не ссылается. */
export const forgetOld = (book: ArtifactBook, id: string) => {
  const row = artifactOf(book.get(id))
  const held = [row?.version, row?.publicVersion]
  const all = versionsOf(book, id)
  const most = row?.kind === CANVAS_KIND ? KEEP_CANVAS_VERSIONS : KEEP_VERSIONS
  const kept = all.filter((version, index) => index < most || held.includes(version.id))
  if (kept.length === all.length) return
  const used = new Set(kept.flatMap(filesOfVersion))

  for (const version of all) {
    if (!kept.includes(version)) book.write(version.id, { deleted: true }, true)
  }
  for (const record of book.records('artfile')) {
    const isOwn = textOf(record, 'artifact') === id
    if (isOwn && isAlive(record) && !used.has(record.id))
      book.write(record.id, { deleted: true }, true)
  }
}
