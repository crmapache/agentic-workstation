import { erasedAt } from '@shared/artifacts'

import { textOf, isAlive } from '../cloud/record-fields'
import type { ArtifactBook } from './artifact-records'
import { artifactsIn } from './artifact-shelf'

/**
 * Корзина артефактов (ADR 0285). Убранная страница остаётся записью с днём удаления: со своими версиями
 * и комментариями она возвращается одним нажатием, на любом компьютере аккаунта. Стирается она отсюда -
 * через TRASH_DAYS или сразу, когда человек так и сказал.
 */
export const putInTrash = (book: ArtifactBook, id: string, now: number) =>
  // Ссылка закрылась: вернувшаяся страница приватная, и открывает её снова человек.
  book.write(id, { trashedAt: now, access: 'private', slug: '', publicVersion: '' }, true)

export const takeFromTrash = (book: ArtifactBook, id: string) =>
  book.write(id, { trashedAt: 0 }, true)

/** Страницы, чей срок в корзине вышел. */
export const overdueIn = (book: ArtifactBook, now: number): string[] =>
  artifactsIn(book).flatMap((row) =>
    row.trashedAt !== null && erasedAt(row.trashedAt) <= now ? [row.id] : [],
  )

/** Стереть со всеми версиями, файлами и заметками. Файлы уйдут со следующей уборкой. */
export const eraseIn = (book: ArtifactBook, id: string) => {
  for (const record of book.records()) {
    const isOwn = record.kind !== 'artifact' && textOf(record, 'artifact') === id
    if (isOwn && isAlive(record)) book.write(record.id, { deleted: true }, true)
  }
  book.write(id, { deleted: true, cover: null, title: '' }, true)
}
