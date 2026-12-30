import { headOf } from './artifact-doc'
import type { StoredDoc } from './artifact-doc'
import type { Owner } from './artifact-owners'
import { paletteOf, artifactOf } from './artifact-records'
import type { VersionRow, ArtifactBook } from './artifact-records'
import { forgetOld } from './artifact-retention'
import { numbersOf, versionsOf } from './artifact-shelf'

/** Что ложится в книгу одним сохранением: байты уже на диске. */
export type NewVersion = {
  id: string
  doc: StoredDoc
  content: Pick<VersionRow, 'file' | 'assets'>
  request: { note: string; author: VersionRow['author']; palette: string | null }
  /** Проект нового артефакта. */
  owner: Owner
  at: number
}

/** Записать версию и показать её; артефакта ещё нет - завести. Возвращает id версии. */
export const keepVersion = (book: ArtifactBook, saved: NewVersion): string => {
  const { id, doc, content, request, owner, at } = saved
  const versions = versionsOf(book, id)
  const numbers = numbersOf(versions)
  const last = Math.max(0, ...numbers.values())
  // Версии до ADR 0315 номера не хранят: старшая уйдёт по сроку, и у остальных он бы сдвинулся.
  for (const { id: known, number } of versions)
    if (number === 0) book.write(known, { number: numbers.get(known) ?? 1 }, true)
  const version = book.create(
    'artver',
    {
      artifact: id,
      at,
      number: last + 1,
      note: request.note.slice(0, 300),
      author: request.author,
      deleted: false,
      ...content,
    },
    { silent: true },
  )
  const fields = { ...headOf(doc), version, changedAt: at }

  const before = artifactOf(book.get(id))
  if (before) {
    // У открытой страницы гости остаются на прежней версии, пока человек не отпустит новую: правку
    // агенту мог подсказать чужой комментарий, а с ней уехал бы и местный файл.
    const publicVersion = before.access === 'public' ? before.publicVersion : ''
    book.write(
      id,
      {
        ...fields,
        publicVersion,
        ...(request.palette !== null && { palette: paletteOf(request.palette) }),
      },
      true,
    )
    forgetOld(book, id)
  } else {
    book.create(
      'artifact',
      {
        ...fields,
        palette: paletteOf(request.palette),
        project: owner.project ?? '',
        projectPath: owner.projectPath ?? '',
        place: owner.place,
        access: 'private',
        guests: true,
        createdAt: at,
        seenAt: at,
        deleted: false,
      },
      { id, silent: true },
    )
  }
  book.commit()

  return version
}
