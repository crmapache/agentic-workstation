import { textOf, isAlive } from '../cloud/record-fields'
import type { ArtifactBook } from './artifact-records'
import { artifactOf } from './artifact-records'
import { versionsOf, filesOfVersion } from './artifact-shelf'

/** Сколько версий хранится: показанная здесь и та, что видят гости, остаются всегда, даже старее. */
const KEEP_VERSIONS = 10

/** Версии сверх потолка уходят, а с ними - файлы, на которые больше никто не ссылается. */
export const forgetOld = (book: ArtifactBook, id: string) => {
  const row = artifactOf(book.get(id))
  const held = [row?.version, row?.publicVersion]
  const all = versionsOf(book, id)
  const kept = all.filter((version, index) => index < KEEP_VERSIONS || held.includes(version.id))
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
