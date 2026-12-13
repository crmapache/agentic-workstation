import { fileURLToPath, pathToFileURL } from 'node:url'

import type { ClipboardMode } from '@shared/file-ops'

/**
 * Пометка Проводника Windows, что файлы в буфере вырезаны, а не скопированы: формат
 * «Preferred DropEffect» с числом DROPEFFECT_*. Electron отдаёт сырой формат системы под таким
 * именем (docs/api/clipboard.md, custom formats).
 */
export const DROP_EFFECT_FORMAT = 'electron application/osclipboard;format="Preferred DropEffect"'

/** Файлы в буфере: Electron 44 сводит к нему CF_HDROP Windows и NSFilenamesPboardType мака. */
export const URI_LIST = 'text/uri-list'

export const PNG = 'image/png'

const DROPEFFECT_COPY = 1
const DROPEFFECT_MOVE = 2
const DROPEFFECT_LINK = 4

/** Список файлов для буфера: адреса file:// через CRLF, как требует RFC 2483. */
export const uriListOf = (paths: readonly string[]): string =>
  paths.map((path) => pathToFileURL(path).href).join('\r\n')

/**
 * Пути файлов из списка буфера. Строки-комментарии (#) и адреса не file:// пропускаются:
 * браузер кладёт сюда и ссылки на страницы, а вставить в дерево можно только файл.
 */
export const pathsOfUriList = (list: string): string[] =>
  list
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('file:'))
    .flatMap((uri) => {
      try {
        return [fileURLToPath(uri)]
      } catch {
        return []
      }
    })

/** Число DropEffect для записи: вырезанное - перенос, скопированное - как пишет сам Проводник. */
export const dropEffectBytes = (mode: ClipboardMode): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(4)

  new DataView(bytes.buffer).setUint32(
    0,
    mode === 'cut' ? DROPEFFECT_MOVE : DROPEFFECT_COPY | DROPEFFECT_LINK,
    true,
  )

  return bytes
}

/** Проводник вырезал (перенос без копии): вставка переносит, как в нём самом. */
export const isMoveEffect = (bytes: Uint8Array): boolean => {
  if (bytes.length < 4) return false

  const effect = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true)

  return (effect & DROPEFFECT_MOVE) !== 0 && (effect & DROPEFFECT_COPY) === 0
}

/** Один и тот же набор путей без учёта порядка и формы юникода (Finder пишет имена в NFD). */
export const samePaths = (left: readonly string[], right: readonly string[]): boolean => {
  const spell = (paths: readonly string[]) =>
    paths.map((path) => path.normalize('NFC')).sort((a, b) => a.localeCompare(b))
  const [a, b] = [spell(left), spell(right)]

  return a.length === b.length && a.every((path, index) => path === b[index])
}
