import { TRACKER_FILE_KEEP_DAYS } from '@shared/tracker-comments'

import type { FileStore } from '../cloud/file-store'
import { CloudFileSync } from '../cloud/file-sync'
import type { BookFile, FileShelf } from '../cloud/file-sync'
import type { TrackerBook } from './tracker-book'
import { sizeOf, isErased, deletedAt, uploadedTo } from './tracker-file-parts'
import type { TrackerRecord } from './tracker-records'
import { flagOf, textOf, isAlive } from './tracker-records'

const DAY_MS = 24 * 60 * 60 * 1000

const fileOf = (record: TrackerRecord, isLocal: boolean): BookFile => ({
  id: record.id,
  name: textOf(record, 'name'),
  size: sizeOf(record),
  uploadedTo: uploadedTo(record),
  // Удалённая запись без отметки времени живой не считается, но и срок её не вышел.
  // Удалённый навсегда срока «Undo» не ждёт: место нужно сейчас.
  deletedAt: isErased(record)
    ? 0
    : isAlive(record)
      ? null
      : (deletedAt(record) ?? Number.MAX_SAFE_INTEGER),
  purged: flagOf(record, 'purged'),
  isLocal,
})

const shelfOf = (book: TrackerBook): FileShelf => ({
  get account() {
    return book.account
  },
  files: () => {
    const isLocal = book.locality()

    return book
      .records()
      .filter((record) => record.kind === 'file')
      .map((record) => fileOf(record, isLocal(record.id)))
  },
  locality: () => book.locality(),
  file: (id) => {
    const record = book.get(id)

    return record?.kind === 'file' ? fileOf(record, book.isLocal(id)) : null
  },
  upload: (id) => book.upload(id),
  setUpload: (id, link) => book.setUpload(id, link),
  markUploaded: (id, account) => void book.write(id, { uploadedTo: account }),
  markPurged: (ids) => {
    for (const id of ids) book.write(id, { purged: true }, true)

    book.commit()
  },
})

/**
 * Файлы комментариев трекера (ADR 0236) - общей отправкой файлов книги (cloud/file-sync.ts).
 * Удалённый файл лежит ещё TRACKER_FILE_KEEP_DAYS: до того его возвращает «Undo».
 */
export class TrackerFileSync extends CloudFileSync {
  constructor(
    book: TrackerBook,
    store: FileStore,
    onChange: () => void,
    ready: () => boolean = () => true,
    now: () => number = Date.now,
  ) {
    super({
      shelf: shelfOf(book),
      store,
      onChange,
      ready,
      now,
      keepMs: TRACKER_FILE_KEEP_DAYS * DAY_MS,
      label: 'tracker',
    })
  }
}
