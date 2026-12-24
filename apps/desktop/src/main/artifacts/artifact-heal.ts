import { refOf, flagOf, textOf, isAlive } from '../cloud/record-fields'
import type { ArtifactBook, ArtifactRecord } from './artifact-records'
import { versionOf, artifactOf } from './artifact-records'
import { versionsOf } from './artifact-shelf'
import { takeFromTrash } from './artifact-trash'

const stampOf = (record: ArtifactRecord, field: string): string => record.fields[field]?.[1] ?? ''

/** Вернувшийся артефакт приватный: ссылку закрыл тот, кто удалял. */
const BACK = {
  deleted: false,
  trashedAt: 0,
  access: 'private',
  slug: '',
  publicVersion: '',
} as const

/**
 * Встречные правки двух компьютеров (как у трекера, tracker-heal.ts): один удалил артефакт, другой без
 * связи сохранил новую версию. Версия, о которой удаление не знало, возвращает артефакт - с ней одной:
 * прежние уже стёрты. Прежняя версия, которую там вернули, удаления не отменяет: её байтов больше нет.
 * Остальное уходит вслед за артефактом, иначе занимало бы место, которого никто не видит. Правило одно на всех
 * компьютерах, и они сходятся.
 */
export const healArtifacts = (book: ArtifactBook) => {
  const changes = book.records('artifact').map((record) => {
    // Здесь убрали в корзину, там без связи сохранили новую версию: страница нужна, она снова на полке.
    if (artifactOf(record)?.trashedAt && stampOf(record, 'version') > stampOf(record, 'trashedAt'))
      return takeFromTrash(book, record.id)
    const isNewer = stampOf(record, 'version') > stampOf(record, 'deleted')
    const isWhole = versionOf(book.get(textOf(record, 'version'))) !== null

    return flagOf(record, 'deleted') && isNewer && isWhole && book.write(record.id, BACK, true)
  })

  for (const record of book.records()) {
    const parent = refOf(record, 'artifact')
    if (record.kind === 'artifact' || !parent || !isAlive(record)) continue
    // Родителя нет - ещё не доехал. Версия новее удаления - едет следом за нею и правка самого артефакта.
    const owner = book.get(parent)
    const isAhead =
      record.kind !== 'artnote' && owner && stampOf(record, 'artifact') > stampOf(owner, 'deleted')
    if (owner && flagOf(owner, 'deleted') && !isAhead)
      changes.push(book.write(record.id, { deleted: true }, true))
  }
  if (changes.some(Boolean)) book.commit()
}

/**
 * Артефакты, чьё лицо (название, обложка) разошлось с содержанием, и версия, по которой его вернуть:
 * показанной версии больше нет - на другом компьютере она ушла как самая старая, пока здесь её возвращали, -
 * или артефакт вернулся после удаления, а оно стёрло название.
 */
export const faceless = (book: ArtifactBook): { artifact: string; version: string }[] =>
  book.records('artifact').flatMap((record) => {
    const row = artifactOf(record)
    const shown = row && versionOf(book.get(row.version))
    if (!row || (shown && row.title)) return []
    const version = shown ?? versionsOf(book, row.id)[0]

    return version ? [{ artifact: row.id, version: version.id }] : []
  })
