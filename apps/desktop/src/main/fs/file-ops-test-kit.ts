import { lstat, mkdir, rename, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, dirname, basename } from 'node:path'

import type { ClipboardMode } from '@shared/file-ops'

import type { ClipboardBoard, FileClipboardPort } from './file-clipboard'
import type { FileOpsHost } from './file-ops-service'
import { FileOpsService } from './file-ops-service'
import type { TrashPlaces } from './trash-places'

/**
 * Общее у тестов действий дерева: настоящая временная папка проекта, корзина в своей временной
 * папке (системную тесты не трогают) и буфер в памяти. Не тест - vitest берёт только *.test.ts.
 */

export const listFilesOf = async (dir: string) => {
  const paths: string[] = []
  const walk = async (relative: string) => {
    for (const entry of await readdir(join(dir, relative), { withFileTypes: true })) {
      const path = relative ? `${relative}/${entry.name}` : entry.name

      if (entry.isDirectory()) await walk(path)
      else paths.push(path)
    }
  }

  await walk('')

  return { paths, truncated: false }
}

const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  )

/** Корзина в папке bin: убранное ложится туда под своим номером, как в настоящей. */
export const folderTrash = (bin: string, trashed: string[] = []): TrashPlaces => ({
  trash: async (absolute) => {
    const place = join(bin, `${trashed.length + 1}-${basename(absolute)}`)

    trashed.push(absolute)
    await mkdir(bin, { recursive: true })
    await rename(absolute, place)

    return place
  },
  restore: async (place, absolute) => {
    if (!(await exists(place))) return 'notInTrash'
    if (await exists(absolute)) return 'exists'

    await mkdir(dirname(absolute), { recursive: true })
    await rename(place, absolute)

    return null
  },
})

/** Буфер в памяти: что положили - то и лежит; cut - пометка «вырезано». */
export class MemoryClipboard implements FileClipboardPort {
  board: ClipboardBoard = { files: [], image: false, cut: false }
  bytes: Buffer | null = null

  read = () => Promise.resolve({ ...this.board, files: [...this.board.files] })

  readImage = () => Promise.resolve(this.bytes)

  write = (paths: readonly string[], mode: ClipboardMode) => {
    this.board = { files: [...paths], image: false, cut: mode === 'cut' }

    return Promise.resolve()
  }

  releaseIf = (paths: readonly string[]) => {
    if (this.board.files.join('\n') === paths.join('\n')) {
      this.board = { files: [], image: false, cut: false }
    }

    return Promise.resolve()
  }

  /** Картинка без файла, как снимок экрана в буфере. */
  image(bytes: Buffer): void {
    this.board = { files: [], image: true, cut: false }
    this.bytes = bytes
  }
}

/** Проект во временной папке: положить и прочитать файл по пути от корня. */
export const projectAt = (root: string) => ({
  put: async (path: string, text: string) => {
    await mkdir(join(root, path, '..'), { recursive: true })
    await writeFile(join(root, path), text)
  },
  read: (path: string) => readFile(join(root, path), 'utf8'),
  has: (path: string) => exists(join(root, path)),
})

/** Сервис на временных папках: корзина - bin, буфер - в памяти. */
export const serviceAt = (bin: string, overrides: Partial<FileOpsHost> = {}) => {
  const trashed: string[] = []
  const revealed: string[] = []
  const clipboard = new MemoryClipboard()
  const service = new FileOpsService({
    listFiles: listFilesOf,
    trash: folderTrash(bin, trashed),
    reveal: (absolute) => void revealed.push(absolute),
    clipboard,
    ...overrides,
  })

  return { service, trashed, revealed, clipboard }
}
