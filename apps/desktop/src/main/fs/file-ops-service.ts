import { isAbsolute } from 'node:path'

import type {
  FileMove,
  EntryKind,
  DroppedItem,
  ClipboardMode,
  FileClipboard,
  FileOpOutcome,
  ReferencePlan,
  FileOpsOutcome,
} from '@shared/file-ops'
import type { ProjectFileList } from '@shared/search'

import type { FileClipboardPort } from './file-clipboard'
import { FileBatch, FileJournal } from './file-journal'
import { placeOf, trashEntry, createEntry, revealEntry } from './file-ops'
import { copyIn, moveIn, IMAGE_NAME, insideRoot, writeBytes } from './file-paste'
import type { FileOpsHistory } from './file-references'
import { ReferenceMover } from './file-references'
import { revertSteps } from './file-revert'
import type { TrashPlaces } from './trash-places'

export type { FileOpsHistory } from './file-references'

export type FileOpsHost = {
  /** Файлы проекта без игнорируемых - тот же список, что у поиска по имени. */
  listFiles: (root: string) => Promise<ProjectFileList>
  /** Корзина системы с местом убранного (trash-places.ts). */
  trash: TrashPlaces
  /** Показать в Finder или Проводнике (shell.showItemInFolder). */
  reveal: (absolute: string) => void
  /** Системный буфер обмена (file-clipboard.ts). */
  clipboard: FileClipboardPort
  history?: FileOpsHistory
  /** Действие (или его отмена) перенесло файлы и папки внутри проекта. */
  moved?: (root: string, moves: readonly FileMove[]) => void
}

/** Папка, где лежит путь от корня: '' - корень. */
const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0))

/**
 * Действия с файлами из дерева (ADR 0043, 0189): создать, перенести с правкой ссылок, дублировать,
 * в корзину, вставить из системного буфера и отменить любое из них. Каждое действие над набором
 * отвечает, что вышло, и ключом отмены в журнале.
 */
export class FileOpsService {
  /** Действия проекта - по очереди: второй перенос считает план по диску после первого. */
  private readonly queues = new Map<string, Promise<unknown>>()
  private readonly journal = new FileJournal()
  private readonly mover: ReferenceMover

  constructor(private readonly host: FileOpsHost) {
    this.mover = new ReferenceMover(host.listFiles, host.history)
  }

  create(root: string, parent: string, name: string, kind: EntryKind): Promise<FileOpsOutcome> {
    return this.queued(root, async () => {
      const batch = new FileBatch()
      const created = await createEntry(root, parent, name, kind)

      if (created.ok) batch.done({ kind: 'add', path: created.path })
      else batch.fail(created.code)

      return batch.outcome(this.journal, root)
    })
  }

  references(root: string, moves: readonly FileMove[]): Promise<ReferencePlan> {
    return this.mover.plan(root, moves)
  }

  /** Перенос набора по одному: каждый следующий планирует ссылки по диску после предыдущего. */
  move(
    root: string,
    moves: readonly FileMove[],
    updateReferences: boolean,
  ): Promise<FileOpsOutcome> {
    return this.queued(root, async () => {
      const batch = new FileBatch()

      for (const move of moves) await this.moveOne(root, move, updateReferences, batch)

      return batch.outcome(this.journal, root)
    })
  }

  /** Копии рядом с оригиналами - «имя copy», как Duplicate в Finder. */
  duplicate(root: string, paths: readonly string[]): Promise<FileOpsOutcome> {
    return this.queued(root, async () => {
      const batch = new FileBatch()

      for (const path of paths) {
        const source = placeOf(root, path)

        this.note(batch, source ? await copyIn(root, source, folderOf(path)) : 'invalidName')
      }

      return batch.outcome(this.journal, root)
    })
  }

  /** В корзину; история сначала запоминает последнее содержимое - его можно вернуть. */
  trash(root: string, paths: readonly string[]): Promise<FileOpsOutcome> {
    return this.queued(root, async () => {
      const batch = new FileBatch()

      for (const path of paths) await this.trashOne(root, path, batch)

      return batch.outcome(this.journal, root)
    })
  }

  /**
   * Вставка из системного буфера в папку toDirectory: файлы - копией (вырезанные - переносом),
   * а без файлов - картинка файлом PNG. Вырезанное после переноса уходит из буфера.
   */
  paste(root: string, toDirectory: string): Promise<FileOpsOutcome> {
    return this.queued(root, async () => {
      const { clipboard } = this.host
      const board = await clipboard.read()
      const batch = new FileBatch()

      if (board.files.length === 0) {
        const bytes = board.image ? await clipboard.readImage() : null

        if (!bytes) return { ok: false, code: 'empty' }

        this.note(batch, await writeBytes(root, toDirectory, IMAGE_NAME, bytes))
      }

      for (const source of board.files) {
        this.note(batch, await (board.cut ? moveIn : copyIn)(root, source, toDirectory))
      }

      if (board.cut && batch.steps.length > 0) await clipboard.releaseIf(board.files)

      return batch.outcome(this.journal, root)
    })
  }

  /**
   * Брошенное мышью - копией в папку toDirectory: пути с диска (Finder, Проводник, строки дерева с
   * ⌥) и файлы без пути байтами. Источник не трогается, как у копии в Finder между дисками.
   */
  importFiles(
    root: string,
    toDirectory: string,
    items: readonly DroppedItem[],
  ): Promise<FileOpsOutcome> {
    return this.queued(root, async () => {
      const batch = new FileBatch()

      for (const item of items) {
        this.note(
          batch,
          item.kind === 'bytes'
            ? await writeBytes(root, toDirectory, item.name, item.bytes)
            : isAbsolute(item.path)
              ? await copyIn(root, item.path, toDirectory)
              : 'invalidName',
        )
      }

      return batch.outcome(this.journal, root)
    })
  }

  /** Что в буфере для вставки в этот проект: свои файлы - путём от корня, чужие - null. */
  async clipboard(root: string): Promise<FileClipboard> {
    const board = await this.host.clipboard.read()

    return {
      files: await Promise.all(board.files.map((path) => insideRoot(root, path))),
      image: board.image,
      cut: board.cut,
    }
  }

  /** Файлы проекта - в системный буфер: Finder, Проводник, чат и само дерево вставят их. */
  async copyToClipboard(
    root: string,
    paths: readonly string[],
    mode: ClipboardMode,
  ): Promise<FileOpOutcome> {
    const places = paths.map((path) => placeOf(root, path))

    if (places.length === 0 || places.some((place) => place === null)) {
      return { ok: false, code: 'invalidName' }
    }

    try {
      await this.host.clipboard.write(places as string[], mode)

      return { ok: true, path: paths[0] ?? '' }
    } catch (error) {
      console.warn('[files] буфер не принял файлы:', error)

      return { ok: false, code: 'failed' }
    }
  }

  /** Вырезанное перенесли окном переноса - убрать его из буфера, если оно всё ещё там. */
  async releaseClipboard(root: string, paths: readonly string[]): Promise<void> {
    const places = paths.map((path) => placeOf(root, path)).filter((place) => place !== null)

    await this.host.clipboard.releaseIf(places)
  }

  /**
   * Отменить действие по ключу журнала; ответ несёт ключ, которым отменяется уже сама отмена, -
   * это и есть повтор. Забытый ключ (перезапуск IDE, давно) - отказ «expired».
   */
  revert(root: string, token: string): Promise<FileOpsOutcome> {
    return this.queued(root, async () => {
      const steps = this.journal.take(root, token)

      if (!steps) return { ok: false, code: 'expired' }

      const batch = new FileBatch()

      await revertSteps(steps, batch, {
        root,
        trash: (path) => this.trashOne(root, path, batch),
        move: (move, references) => this.moveOne(root, move, references, batch),
        restore: (place, absolute) => this.host.trash.restore(place, absolute),
        settle: (paths) => this.host.history?.settle(root, paths) ?? Promise.resolve(),
      })

      return batch.outcome(this.journal, root)
    })
  }

  /** Показать в Finder или Проводнике: диск только читается, очередь проекта не нужна. */
  reveal(root: string, path: string): Promise<FileOpOutcome> {
    return revealEntry(root, path, this.host.reveal)
  }

  private async moveOne(
    root: string,
    move: FileMove,
    references: boolean,
    batch: FileBatch,
  ): Promise<void> {
    const moved = await this.mover.move(root, move, references)

    if (!moved.ok) return batch.fail(moved.code)

    batch.done({ kind: 'move', from: move.from, to: moved.path, references })
    batch.references.count += moved.references
    batch.references.files += moved.files
    batch.references.skipped += moved.skipped
  }

  private async trashOne(root: string, path: string, batch: FileBatch): Promise<void> {
    const { history, trash } = this.host

    await history?.settle(root, [path])

    const trashed = await trashEntry(root, path, trash.trash)

    if (!trashed.ok) return batch.fail(trashed.code)

    await history?.settle(root, [path])
    batch.done({ kind: 'trash', path, place: trashed.place })
  }

  private note(batch: FileBatch, result: Awaited<ReturnType<typeof copyIn>>): void {
    if (result === null) return
    if (typeof result === 'string') batch.fail(result)
    else batch.done(result)
  }

  private queued(root: string, job: () => Promise<FileOpsOutcome>): Promise<FileOpsOutcome> {
    const run = (this.queues.get(root) ?? Promise.resolve()).then(job, job).then((outcome) => {
      if (outcome.ok && outcome.effect.moved.length > 0) {
        this.host.moved?.(root, outcome.effect.moved)
      }

      return outcome
    })

    this.queues.set(
      root,
      run.catch(() => undefined),
    )

    return run
  }
}
