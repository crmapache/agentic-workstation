import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'

import { shell, dialog } from 'electron'
import type { BrowserWindow } from 'electron'

import { extensionOf } from '@shared/file-extension'
import type { PictureView } from '@shared/message-draft'
import type { TrackerStagedFile } from '@shared/tracker-comments'
import { isPictureFile } from '@shared/tracker-comments'

import { PICTURE_FILE_MAX_BYTES } from '../agents/images/images.constants'
import { pictureView } from '../agents/images/picture-view'
import { thumbnailOfBytes } from '../agents/images/thumbnail'
import type { TrackerFileSync } from './tracker-file-sync'
import type { TrackerFileStore } from './tracker-files'
import { fileTypeOf, FileRefused } from './tracker-files'
import { textOf, numberOf } from './tracker-records'
import type { TrackerService } from './tracker-service'
import type { TrackerPlace } from './tracker-spaces'

/**
 * Что открывается своей программой прямо из комментария: картинки, документы, видео и текст.
 * Остальное (скрипт, приложение, архив) показывается в Finder: файл мог приложить ИИ, а
 * `.command` или `.app` по щелчку исполнились бы.
 */
const OPENS: ReadonlySet<string> = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'heic',
  'avif',
  'bmp',
  'pdf',
  'txt',
  'md',
  'log',
  'csv',
  'json',
  'mp4',
  'mov',
  'webm',
  'mp3',
  'm4a',
  'wav',
  'docx',
  'xlsx',
  'pptx',
  'pages',
  'numbers',
  'key',
])

/**
 * Сколько миниатюр картинок помнится для телефона (ADR 0236): по ~25 КБ, это пара мегабайт, а
 * экран карточки на телефоне берёт из них несколько последних.
 */
const THUMBNAILS_KEPT = 100

/** Положенные файлы и те, что не легли (нет такого, папка, больше потолка). */
export type StagedPaths = { files: TrackerStagedFile[]; refused: string[] }

/**
 * Файлы комментариев для окна и модели (ADR 0236): положить файл в папку трекера до правки,
 * найти файл карточки этой доски, скачать его из облака, показать картинку и открыть. Файл чужой
 * доски не отдаётся: окно и модель называют его id, а сужение по проектам - граница.
 */
export class TrackerFileDesk {
  /** Миниатюры по id файла; пустая строка - Electron картинку не разжал, пробовать снова незачем. */
  private readonly thumbnails = new Map<string, string>()

  constructor(
    private readonly tracker: TrackerService,
    private readonly store: TrackerFileStore,
    private readonly sync: TrackerFileSync,
  ) {}

  /** Положить файлы с диска; что не легло - называется, а не роняет остальное. */
  async stagePaths(paths: readonly string[]): Promise<StagedPaths> {
    const files: TrackerStagedFile[] = []
    const refused: string[] = []

    for (const path of paths) {
      // Путь - только абсолютный: относительный разрешился бы от папки процесса IDE.
      if (!isAbsolute(path)) {
        refused.push(path)
        continue
      }

      try {
        files.push(await this.store.stageFrom(path))
      } catch (error) {
        if (!(error instanceof FileRefused)) console.warn('[tracker] файл не лёг:', error)

        refused.push(path)
      }
    }

    return { files, refused }
  }

  /** Положить вставленное из буфера (скриншот, файл без пути); не легло - null. */
  async stagePasted(name: string, bytes: Buffer): Promise<TrackerStagedFile | null> {
    try {
      return await this.store.stageBytes(name, bytes)
    } catch (error) {
      if (!(error instanceof FileRefused)) console.warn('[tracker] вставка не легла:', error)

      return null
    }
  }

  /**
   * Системный выбор файлов для комментария; отмена - пусто. Берётся не больше max (места в
   * комментарии): лишнее не копируется и считается отказом, а не ложится на диск зря.
   */
  async pick(window: BrowserWindow | null, max: number): Promise<StagedPaths> {
    const options = {
      properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled) return { files: [], refused: [] }

    const staged = await this.stagePaths(result.filePaths.slice(0, Math.max(0, max)))

    return { ...staged, refused: [...staged.refused, ...result.filePaths.slice(Math.max(0, max))] }
  }

  /** Убрать положенные, но не приложенные файлы (крестик в окне, отказ правки). */
  discard(ids: readonly string[]) {
    return this.store.discard(ids)
  }

  /** Путь файла на этом компьютере (скачанного, если надо); null - не этой доски или не достать. */
  async localPath(place: TrackerPlace, fileId: string): Promise<string | null> {
    const record = await this.tracker.record(place, fileId, 'file')

    if (!record || !(await this.sync.ensureLocal(fileId))) return null

    return this.store.pathOf(fileId, textOf(record, 'name'))
  }

  /** Картинка файла для окна: превью (whole false) или целиком. */
  async preview(place: TrackerPlace, fileId: string, whole: boolean): Promise<PictureView | null> {
    const record = await this.tracker.record(place, fileId, 'file')
    const type = record ? textOf(record, 'type') || fileTypeOf(textOf(record, 'name')) : ''

    if (
      !record ||
      !isPictureFile({ type }) ||
      (numberOf(record, 'size') ?? 0) > PICTURE_FILE_MAX_BYTES
    )
      return null

    const path = await this.localPath(place, fileId)

    if (!path) return null

    try {
      return pictureView({ bytes: await readFile(path), type }, whole)
    } catch (error) {
      console.warn('[tracker] картинка файла не прочиталась:', error)

      return null
    }
  }

  /**
   * Миниатюра картинки для телефона (data URL JPEG): только из байтов, что уже лежат здесь, -
   * облако ради телефона не качается; null - не этой доски, не картинка, байтов нет или Electron
   * её не разжал. Байты под id не меняются, поэтому миниатюра делается один раз: телефон
   * перечитывает карточку на каждую перемену трекера.
   */
  async thumbnail(place: TrackerPlace, fileId: string): Promise<string | null> {
    const record = await this.tracker.record(place, fileId, 'file')
    const name = record ? textOf(record, 'name') : ''
    const type = record ? textOf(record, 'type') || fileTypeOf(name) : ''

    if (
      !record ||
      !isPictureFile({ type }) ||
      (numberOf(record, 'size') ?? 0) > PICTURE_FILE_MAX_BYTES ||
      !this.store.has(fileId)
    )
      return null

    const kept = this.thumbnails.get(fileId)

    if (kept !== undefined) return kept || null

    try {
      const made = thumbnailOfBytes(await readFile(this.store.pathOf(fileId, name)))

      this.thumbnails.set(fileId, made)
      if (this.thumbnails.size > THUMBNAILS_KEPT) {
        this.thumbnails.delete(this.thumbnails.keys().next().value ?? fileId)
      }

      return made || null
    } catch (error) {
      console.warn('[tracker] миниатюра файла не прочиталась:', error)

      return null
    }
  }

  /** Открыть файл своей программой или показать в Finder; false - файла не достать. */
  async open(place: TrackerPlace, fileId: string, reveal: boolean): Promise<boolean> {
    const path = await this.localPath(place, fileId)

    if (!path) return false

    if (reveal || !OPENS.has(extensionOf(path))) {
      shell.showItemInFolder(path)

      return true
    }

    return (await shell.openPath(path)) === ''
  }
}
