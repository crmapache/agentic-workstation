import type { ArtifactCard } from '@shared/artifacts'

import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'
import { sideOf } from '@agentic-workstation/artifact-kit/comments/thread'

import type { BookFile, FileShelf, FileProblem } from '../cloud/file-sync'
import { flagOf, textOf, isAlive, numberOf } from '../cloud/record-fields'
import type { VersionRow, ArtifactRow, ArtifactBook, ArtifactRecord } from './artifact-records'
import { noteOf, versionOf, artifactOf } from './artifact-records'

/** Чтение книги: полка, версии, файлы и ветки - без правок. */
export const artifactsIn = (book: ArtifactBook): ArtifactRow[] =>
  book
    .records('artifact')
    .flatMap((record) => artifactOf(record) ?? [])
    .sort((a, b) => b.changedAt - a.changedAt)

export const versionsOf = (book: ArtifactBook, artifact: string): VersionRow[] =>
  book
    .records('artver')
    .flatMap((record) => versionOf(record) ?? [])
    .filter((version) => version.artifact === artifact)
    // Две версии в одну миллисекунду: новее та, что в книге позже.
    .toReversed()
    .sort((a, b) => b.at - a.at)

/**
 * Номера версий, как их называют вслух («верни как в третьей»). Номер хранит сама запись; у версий до ADR 0315
 * его нет, а два компьютера без связи могли дать один и тот же - тогда поздняя версия берёт следующий.
 */
export const numbersOf = (versions: readonly VersionRow[]): Map<string, number> => {
  const numbers = new Map<string, number>()
  let last = 0

  for (const version of versions.toReversed()) {
    last = Math.max(version.number, last + 1)
    numbers.set(version.id, last)
  }

  return numbers
}

/** Файлы, на которые версия ссылается: страница и её картинки. */
export const filesOfVersion = (version: VersionRow): string[] => [
  version.file,
  ...Object.values(version.assets),
]

export const notesOf = (book: ArtifactBook, artifact: string): Thread[] =>
  book
    .records('artnote')
    .flatMap((record) => noteOf(record) ?? [])
    .filter((note) => note.artifact === artifact)

/** Байты всех живых файлов артефакта - вместе с прежними версиями. */
export const sizeOf = (book: ArtifactBook, artifact: string): number =>
  book
    .records('artfile')
    .filter((record) => isAlive(record) && textOf(record, 'artifact') === artifact)
    .reduce((sum, record) => sum + (numberOf(record, 'size') ?? 0), 0)

export type ShelfFacts = {
  /** Почему файл не ушёл в облако. */
  problem: (fileId: string) => FileProblem | null
  /** Ветки публичной страницы: их держит сервер, здесь - последние прочитанные. */
  guestThreads: (artifact: string) => readonly Thread[]
  linkOf: (slug: string) => string
  /** Открытые проекты, на чьей полке стоит страница. */
  projectsOf: (row: ArtifactRow) => string[]
}

export const cardOf = (book: ArtifactBook, row: ArtifactRow, facts: ShelfFacts): ArtifactCard => {
  const guests = facts.guestThreads(row.id)
  const threads = [...notesOf(book, row.id), ...guests]
  const version = versionOf(book.get(row.version))
  const isNew = guests.some(
    (thread) =>
      !thread.resolved &&
      thread.messages.some((one) => sideOf(one) === 'guest' && !one.gone && one.time > row.seenAt),
  )

  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    palette: row.palette,
    project: row.project,
    projects: facts.projectsOf(row),
    access: row.access,
    link: row.access === 'public' && row.slug ? facts.linkOf(row.slug) : null,
    behind: behindOf(book, row),
    guests: row.guests,
    createdAt: row.createdAt,
    changedAt: row.changedAt,
    size: sizeOf(book, row.id),
    comments: threads.filter((thread) => !thread.resolved).length,
    fresh: isNew,
    waiting: version
      ? filesOfVersion(version).some((id) => facts.problem(id) === 'accountFull')
      : false,
    cover: row.cover,
    version: row.version,
    trashedAt: row.trashedAt,
  }
}

/** Чего гости ещё не видели: версия поменялась, и вот её новые файлы. */
const behindOf = (book: ArtifactBook, row: ArtifactRow): ArtifactCard['behind'] => {
  if (row.access !== 'public' || row.publicVersion === row.version) return null
  const known = versionOf(book.get(row.publicVersion))?.assets ?? {}
  const files = Object.entries(versionOf(book.get(row.version))?.assets ?? {})
    .filter(([src]) => !Object.hasOwn(known, src))
    .map(([, id]) => book.get(id))

  return { files: files.flatMap((record) => (record ? [textOf(record, 'name')] : [])) }
}

const fileOf = (record: ArtifactRecord, isLocal: boolean): BookFile => ({
  id: record.id,
  name: textOf(record, 'name'),
  size: numberOf(record, 'size') ?? 0,
  uploadedTo: textOf(record, 'uploadedTo'),
  deletedAt: isAlive(record) ? null : 0,
  purged: flagOf(record, 'purged'),
  isLocal,
})

/** Файлы артефактов глазами отправки в облако (cloud/file-sync.ts). */
export const fileShelfOf = (book: ArtifactBook): FileShelf => ({
  get account() {
    return book.account
  },
  files: () => {
    const isLocal = book.locality()

    return book.records('artfile').map((record) => fileOf(record, isLocal(record.id)))
  },
  locality: () => book.locality(),
  file: (id) => {
    const record = book.get(id)

    return record?.kind === 'artfile' ? fileOf(record, book.isLocal(id)) : null
  },
  upload: (id) => book.upload(id),
  setUpload: (id, link) => book.setUpload(id, link),
  markUploaded: (id, account) => void book.write(id, { uploadedTo: account }),
  markPurged: (ids) => {
    for (const id of ids) book.write(id, { purged: true }, true)

    book.commit()
  },
})
