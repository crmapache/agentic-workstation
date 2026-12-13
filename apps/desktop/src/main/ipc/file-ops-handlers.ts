import type { FileMove, EntryKind, DroppedItem, ClipboardMode } from '@shared/file-ops'
import { DROPPED_BYTES_MAX } from '@shared/file-ops'
import type { FileOpsInvokeContract } from '@shared/ipc/file-ops.contract'

import type { FileOpsService } from '../fs/file-ops-service'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { InvokeHandlers } from './handle'
import { assertString } from './validate'
import { projectRootOf } from './workspace-handlers'

type FileOpsChannels = keyof FileOpsInvokeContract

const assertKind = (kind: unknown): EntryKind => {
  if (kind !== 'file' && kind !== 'directory') throw new Error('Ожидалось file или directory')

  return kind
}

const assertMode = (mode: unknown): ClipboardMode => {
  if (mode !== 'copy' && mode !== 'cut') throw new Error('Ожидалось copy или cut')

  return mode
}

/** Непустой список строк: набор, над которым действие. */
const assertPaths = (paths: unknown, name: string): string[] => {
  if (!Array.isArray(paths) || paths.length === 0) throw new Error(`Ожидался список в поле ${name}`)

  paths.forEach((path, index) => assertString(path, `${name}[${index}]`))

  return paths as string[]
}

const assertMoves = (moves: unknown): FileMove[] => {
  if (!Array.isArray(moves) || moves.length === 0) throw new Error('Ожидался список переносов')

  return moves.map((move: unknown, index) => {
    const { from, to } = (
      typeof move === 'object' && move !== null ? move : {}
    ) as Partial<FileMove>

    assertString(from, `moves[${index}].from`)
    assertString(to, `moves[${index}].to`)

    return { from, to }
  })
}

/** Брошенное мышью: путь с диска или имя с байтами; ничего иного окно прислать не может. */
const assertDropped = (items: unknown): DroppedItem[] => {
  if (!Array.isArray(items) || items.length === 0) throw new Error('Ожидался список брошенного')

  return items.map((item: unknown, index) => {
    const { kind, path, name, bytes } = (
      typeof item === 'object' && item !== null ? item : {}
    ) as Partial<{ kind: string; path: string; name: string; bytes: unknown }>

    if (kind === 'path') {
      assertString(path, `items[${index}].path`)

      return { kind, path }
    }

    assertString(name, `items[${index}].name`)

    if (
      kind !== 'bytes' ||
      !(bytes instanceof Uint8Array) ||
      bytes.byteLength > DROPPED_BYTES_MAX
    ) {
      throw new Error(`Ожидались байты файла не больше потолка в items[${index}]`)
    }

    return { kind, name, bytes }
  })
}

const assertFlag = (value: unknown, name: string): boolean => {
  if (typeof value !== 'boolean') throw new Error(`Ожидалось да или нет в поле ${name}`)

  return value
}

/**
 * Каналы действий с файлами из дерева: проект - только открытый, поля - строки. Пути внутри
 * проекта проверяет сам модуль (placeOf): там же, где по ним ходят. Ключ отмены - только тот,
 * что журнал выдал этому проекту.
 */
export const createFileOpsHandlers = (
  workspace: WorkspaceService,
  files: FileOpsService,
): Pick<InvokeHandlers, FileOpsChannels> => ({
  'files:create': ({ projectId, parent, name, kind }) => {
    assertString(parent, 'parent')
    assertString(name, 'name')

    return files.create(projectRootOf(workspace, projectId), parent, name, assertKind(kind))
  },
  'files:references': ({ projectId, moves }) =>
    files.references(projectRootOf(workspace, projectId), assertMoves(moves)),
  'files:move': ({ projectId, moves, updateReferences }) =>
    files.move(
      projectRootOf(workspace, projectId),
      assertMoves(moves),
      assertFlag(updateReferences, 'updateReferences'),
    ),
  'files:duplicate': ({ projectId, paths }) =>
    files.duplicate(projectRootOf(workspace, projectId), assertPaths(paths, 'paths')),
  'files:trash': ({ projectId, paths }) =>
    files.trash(projectRootOf(workspace, projectId), assertPaths(paths, 'paths')),
  'files:paste': ({ projectId, toDirectory }) => {
    assertString(toDirectory, 'toDirectory')

    return files.paste(projectRootOf(workspace, projectId), toDirectory)
  },
  'files:import': ({ projectId, toDirectory, items }) => {
    assertString(toDirectory, 'toDirectory')

    return files.importFiles(projectRootOf(workspace, projectId), toDirectory, assertDropped(items))
  },
  'files:clipboard': ({ projectId }) => files.clipboard(projectRootOf(workspace, projectId)),
  'files:toClipboard': ({ projectId, paths, mode }) =>
    files.copyToClipboard(
      projectRootOf(workspace, projectId),
      assertPaths(paths, 'paths'),
      assertMode(mode),
    ),
  'files:releaseClipboard': ({ projectId, paths }) =>
    files.releaseClipboard(projectRootOf(workspace, projectId), assertPaths(paths, 'paths')),
  'files:revert': ({ projectId, token }) => {
    assertString(token, 'token')

    return files.revert(projectRootOf(workspace, projectId), token)
  },
  'files:reveal': ({ projectId, path }) => {
    assertString(path, 'path')

    return files.reveal(projectRootOf(workspace, projectId), path)
  },
})
