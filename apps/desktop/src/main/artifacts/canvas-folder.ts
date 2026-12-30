import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, realpath } from 'node:fs/promises'
import { join, basename, relative, isAbsolute } from 'node:path'

import {
  CANVAS_ENTRY,
  canvasTypeOf,
  isCanvasPath,
  isSourcePath,
  CANVAS_LIMITS,
} from '@agentic-workstation/artifact-kit/canvas/plain'

import { BadFiles, looksSecret } from './artifact-import'
import type { NewAsset } from './artifact-import'
import { imageSizeOf } from './image-size'

/** Файл папки: путь от её корня через `/` и байты. */
export type FolderFile = { path: string; bytes: Buffer }

/** Служебное рядом со страницей: в холст не идёт и ошибкой не считается. */
const IGNORED = /^(\..*|thumbs\.db|desktop\.ini|.*\.map)$/i
/** Что в исходниках прототипа не его: зависимости и сборки берутся из проекта заново. */
const IGNORED_IN_SOURCE = /^(\..*|node_modules|dist|build|out|coverage|.*\.(map|tsbuildinfo|log))$/i

const isTextFile = (path: string): boolean =>
  /^(text\/|application\/json)/.test(canvasTypeOf(path) ?? '')

/** Пустой файл стилей - обычное дело, а хранилище пустых не держит: перевод строки странице безразличен. */
const filled = ({ path, bytes }: FolderFile): FolderFile => ({
  path,
  bytes: bytes.length === 0 ? Buffer.from('\n') : bytes,
})

const mb = (bytes: number) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`

type Walk = {
  ignored: RegExp
  /** Папка, в которую не заходить: сборка, лежащая внутри исходников. */
  except?: string | undefined
  most: { files: number; bytes: number }
  what: string
}

/**
 * Файлы папки агента. Ссылки пропускаем: в папке прототипа это node_modules проекта или путь наружу, а в
 * холст идёт только то, что лежит в ней самой.
 */
const readFolder = async (root: string, walk: Walk): Promise<FolderFile[]> => {
  const files: FolderFile[] = []
  const problems: string[] = []
  let total = 0

  const enter = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (walk.ignored.test(entry.name) || path === walk.except || entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        await enter(path)
        continue
      }
      if (!entry.isFile()) continue
      if (looksSecret(path)) {
        problems.push(`${path}: looks like a file with keys, it does not go into a canvas`)
        continue
      }
      const { size } = await lstat(path)
      total += size
      if (files.length >= walk.most.files) {
        throw new BadFiles([
          `${walk.what} has more than ${walk.most.files} files: keep only what the page uses`,
        ])
      }
      if (total > walk.most.bytes)
        throw new BadFiles([`${walk.what} is larger than ${mb(walk.most.bytes)}`])
      // Mac хранит «й» двумя знаками, а в разметке он один: без общей формы файл не нашёлся бы.
      const name = relative(root, path).split('\\').join('/').normalize('NFC')
      files.push({ path: name, bytes: await readFile(path) })
    }
  }

  await enter(root)
  if (problems.length) throw new BadFiles(problems)

  return files.sort((a, b) => (a.path < b.path ? -1 : 1))
}

const folderAt = async (path: string, name: string): Promise<string> => {
  if (!isAbsolute(path)) throw new BadFiles([`"${name}" is the full path of a folder`])
  const real = await realpath(path).catch(() => null)
  const info = real === null ? null : await lstat(real)
  if (real === null || !info?.isDirectory())
    throw new BadFiles([`${path}: there is no such folder`])

  return real
}

/** Готовая страница: index.html и всё, что она грузит. */
export const readCanvas = async (folder: string): Promise<FolderFile[]> => {
  const root = await folderAt(folder, 'folder')
  const files = await readFolder(root, {
    ignored: IGNORED,
    most: CANVAS_LIMITS,
    what: 'The folder',
  })
  const problems = files.flatMap(({ path, bytes }) => {
    if (!isCanvasPath(path))
      return [`${path}: rename it, such a name does not open on every computer`]

    if (bytes.length === 0 && !isTextFile(path)) return [`${path}: the file is empty`]

    return canvasTypeOf(path) === null ? [`${path}: a page does not load files of this type`] : []
  })
  if (!files.some(({ path }) => path === CANVAS_ENTRY))
    problems.unshift(`${folder}: there is no ${CANVAS_ENTRY}, the canvas opens with it`)
  if (problems.length) throw new BadFiles(problems)

  return files.map(filled)
}

/** Исходники, из которых страница собрана: их агент получит обратно, когда будет править холст. */
export const readSource = async (source: string, folder: string): Promise<FolderFile[]> => {
  const root = await folderAt(source, 'source')
  const files = await readFolder(root, {
    ignored: IGNORED_IN_SOURCE,
    except: await folderAt(folder, 'folder'),
    most: { files: CANVAS_LIMITS.sourceFiles, bytes: CANVAS_LIMITS.sourceBytes },
    what: 'The source folder',
  })
  if (files.length === 0) throw new BadFiles([`${source}: there is nothing to keep`])
  const strange = files.filter(({ path }) => !isSourcePath(path))
  if (strange.length > 0) {
    throw new BadFiles(
      strange.map(({ path }) => `${path}: rename it, such a name does not open on every computer`),
    )
  }

  return files
}

/** Байты файлом артефакта: одинаковые файлы двух версий занимают место один раз. */
export const assetFrom = (name: string, type: string, bytes: Buffer): NewAsset => ({
  src: `asset:${createHash('sha256').update(bytes).digest('hex')}`,
  bytes,
  asset: {
    name,
    type,
    size: bytes.length,
    ...(type.startsWith('image/') ? imageSizeOf(bytes) : null),
  },
})

export const assetOfFile = ({ path, bytes }: FolderFile): NewAsset =>
  assetFrom(basename(path), canvasTypeOf(path)?.split(';')[0] ?? 'application/octet-stream', bytes)
