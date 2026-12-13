import { clipboard, ClipboardItem } from 'electron'

import type { ClipboardMode } from '@shared/file-ops'

import { IS_WINDOWS } from '../platform'
import {
  PNG,
  URI_LIST,
  samePaths,
  uriListOf,
  isMoveEffect,
  pathsOfUriList,
  dropEffectBytes,
  DROP_EFFECT_FORMAT,
} from './file-clipboard.utils'

/** Что в буфере для дерева: файлы (абсолютные пути), есть ли картинка, вырезаны ли файлы. */
export type ClipboardBoard = { files: string[]; image: boolean; cut: boolean }

/** Системный буфер для действий с файлами; в тестах - свой, в памяти. */
export type FileClipboardPort = {
  read: () => Promise<ClipboardBoard>
  /** Байты картинки PNG; null - картинки нет. */
  readImage: () => Promise<Buffer | null>
  write: (paths: readonly string[], mode: ClipboardMode) => Promise<void>
  /**
   * Убрать из буфера эти файлы, если они всё ещё там: после переноса их на старом месте нет,
   * и вторая вставка лишь сказала бы «нет на диске». Так делает и Проводник.
   */
  releaseIf: (paths: readonly string[]) => Promise<void>
}

const blobBytes = async (item: ClipboardItem, type: string) => {
  const payload = await item.getType(type)

  return payload instanceof Blob ? new Uint8Array(await payload.arrayBuffer()) : new Uint8Array()
}

/**
 * Системный буфер через Electron 44: text/uri-list - это и копия файлов Finder, и Проводника,
 * и то, что Finder и Проводник примут вставкой. Пометки «вырезано» у буфера мака нет, поэтому
 * вырезанное IDE помнит сама - пока в буфере лежит ровно оно.
 */
export class SystemFileClipboard implements FileClipboardPort {
  private cutPaths: readonly string[] | null = null

  async read(): Promise<ClipboardBoard> {
    const items = await clipboard.read()
    const files: string[] = []
    let image = false
    let moveEffect = false

    for (const item of items) {
      if (item.types.includes(URI_LIST)) {
        files.push(...pathsOfUriList(await (await item.getType(URI_LIST)).text()))
      }
      if (item.types.includes(DROP_EFFECT_FORMAT)) {
        moveEffect ||= isMoveEffect(await blobBytes(item, DROP_EFFECT_FORMAT))
      }

      image ||= item.types.includes(PNG)
    }

    const unique = [...new Set(files)]
    const ours = this.cutPaths !== null && samePaths(unique, this.cutPaths)

    // Рядом с файлом из Finder лежит и картинка - его значок: вставляется файл, а не значок.
    return {
      files: unique,
      image: unique.length === 0 && image,
      cut: unique.length > 0 && (moveEffect || ours),
    }
  }

  async readImage(): Promise<Buffer | null> {
    for (const item of await clipboard.read()) {
      if (item.types.includes(PNG)) return Buffer.from(await blobBytes(item, PNG))
    }

    return null
  }

  async write(paths: readonly string[], mode: ClipboardMode): Promise<void> {
    const entries: Record<string, string | Blob> = {
      [URI_LIST]: uriListOf(paths),
      // Вставка в редактор, терминал и чат без файлов - полные пути, по строке на файл.
      'text/plain': paths.join('\n'),
    }

    if (IS_WINDOWS) entries[DROP_EFFECT_FORMAT] = new Blob([dropEffectBytes(mode)])

    await clipboard.write([new ClipboardItem(entries)])
    this.cutPaths = mode === 'cut' ? [...paths] : null
  }

  async releaseIf(paths: readonly string[]): Promise<void> {
    const { files } = await this.read()

    if (files.length > 0 && samePaths(files, paths)) clipboard.clear()
    if (this.cutPaths && samePaths(this.cutPaths, paths)) this.cutPaths = null
  }
}
