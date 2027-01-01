import { isAbsolute } from 'node:path'

import { app } from 'electron'

import type { EditorInvokeContract } from '@shared/ipc/editor.contract'

import type { DefinitionService } from '../definitions/definition-service'
import { readImageFile, readOutsideImageFile } from '../fs/image-file'
import { readPdfFile, readOutsidePdfFile } from '../fs/pdf-file'
import { resolveInsideRoot } from '../fs/project-paths'
import { readTextFile, readOutsideTextFile } from '../fs/text-file'
import { writeTextFile, writeOutsideTextFile } from '../fs/text-write'
import type { LocalHistory } from '../history/local-history'
import { readWebImage } from '../preview/web-image'
import { fetchWebImage } from '../preview/web-image-session'
import type { HarnessDesk } from '../project-harness/harness-desk'
import { editorSaved, allowUnsavedQuit } from '../window/editor-save'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { InvokeHandlers } from './handle'
import { assertString } from './validate'
import { projectRootOf } from './workspace-handlers'

type EditorChannels = keyof EditorInvokeContract

const assertBoolean = (value: unknown, name: string): boolean => {
  if (typeof value !== 'boolean') throw new Error(`Ожидалось да или нет в поле ${name}`)

  return value
}

const versionOrNull = (value: unknown, name: string): string | null => {
  if (value === null || value === undefined) return null

  assertString(value, name)

  return value
}

const assertOffset = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error('Ожидалось смещение в тексте в поле offset')
  }

  return value
}

/**
 * Чей файл просит окно: проекта (путь от корня) или вне проекта (абсолютный путь). Ровно
 * одно из двух; проект - только открытый, и у файла вне проекта тоже.
 */
const fileTarget = (
  workspace: WorkspaceService,
  {
    projectId,
    relativePath,
    absolutePath,
  }: Partial<Record<'projectId' | 'relativePath' | 'absolutePath', unknown>>,
): { rootPath: string; relativePath: string } | { absolutePath: string } => {
  const rootPath = projectRootOf(workspace, projectId)

  if (absolutePath !== undefined && relativePath !== undefined) {
    throw new Error('Ожидался один путь: от корня или абсолютный')
  }

  if (absolutePath !== undefined) {
    assertString(absolutePath, 'absolutePath')

    return { absolutePath }
  }

  assertString(relativePath, 'relativePath')

  return { rootPath, relativePath }
}

/**
 * Каналы редактора: проект - только открытый, поля - нужного типа, дальше - main/fs. Файлы
 * проекта видит локальная история (ADR 0045): открытый файл она запоминает как есть, а
 * сохранение - своей правкой, а не «извне».
 */
export const createEditorHandlers = (
  workspace: WorkspaceService,
  history: LocalHistory,
  definitions: DefinitionService,
  harnessFile: Pick<HarnessDesk, 'writing' | 'isEditable'>,
): Pick<InvokeHandlers, EditorChannels> => ({
  'fs:readFile': async (request) => {
    const target = fileTarget(workspace, request)
    const known = versionOrNull(request.known, 'known')

    if ('absolutePath' in target) return readOutsideTextFile(target.absolutePath, known)

    const read = await readTextFile(target.rootPath, target.relativePath, known)

    if (read.kind !== 'missing' && read.kind !== 'unchanged') {
      history.opened(target.rootPath, target.relativePath)
    }

    // Пометка «только чтение» на HARNESS.md - от ИИ, а не от человека: редактор его правит.
    return read.kind === 'text' && harnessFile.isEditable(target.rootPath, target.relativePath)
      ? { ...read, readOnly: false }
      : read
  },
  'fs:writeFile': async (request) => {
    const target = fileTarget(workspace, request)
    const { text, bom, expected, base, outside } = request

    assertString(text, 'text')

    const write = {
      text,
      bom: assertBoolean(bom, 'bom'),
      expected: versionOrNull(expected, 'expected'),
      base: versionOrNull(base, 'base'),
      outside: outside === undefined ? false : assertBoolean(outside, 'outside'),
    }

    if ('absolutePath' in target) return writeOutsideTextFile(target.absolutePath, write)

    const { rootPath, relativePath } = target
    const tracked = await history.beforeWrite(rootPath, relativePath, 'edit')
    // HARNESS.md проекта без личного слоя помечен «только чтение» (ADR 0319): человек в
    // редакторе его правит, а пометка после записи возвращается.
    const written = await harnessFile.writing(rootPath, relativePath, () =>
      writeTextFile(rootPath, relativePath, write),
    )

    if (written.kind === 'saved' && tracked !== null) {
      void history.settle(rootPath, [tracked], 'edit')
    }

    return written
  },
  // Файл проекта - только внутри корня; файл вне проекта открыт ссылкой и читается так же, как
  // его читает вкладка (fs:readFile).
  'editor:definition': (request) => {
    const target = fileTarget(workspace, request)
    const { version, offset, text } = request
    const file =
      'absolutePath' in target
        ? target.absolutePath
        : resolveInsideRoot(target.rootPath, target.relativePath)

    assertString(version, 'version')
    if (text !== undefined) assertString(text, 'text')
    if (!file || !isAbsolute(file)) throw new Error('Путь файла вне проекта')

    const question = { version, offset: assertOffset(offset) }

    return definitions.find(
      projectRootOf(workspace, request.projectId),
      file,
      text === undefined ? question : { ...question, text },
    )
  },
  'fs:readImage': (request) => {
    const target = fileTarget(workspace, request)
    const known = versionOrNull(request.known, 'known')

    if ('absolutePath' in target) return readOutsideImageFile(target.absolutePath, known)

    return readImageFile(target.rootPath, target.relativePath, known)
  },
  'fs:readPdf': (request) => {
    const target = fileTarget(workspace, request)
    const known = versionOrNull(request.known, 'known')

    if ('absolutePath' in target) return readOutsidePdfFile(target.absolutePath, known)

    return readPdfFile(target.rootPath, target.relativePath, known)
  },
  'preview:readWebImage': ({ url }) => {
    assertString(url, 'url')

    return readWebImage(url, fetchWebImage)
  },
  'editor:savedAll': ({ unsaved }) => {
    editorSaved(Number.isInteger(unsaved) && unsaved > 0 ? unsaved : 0)
  },
  'editor:allowQuit': ({ quit }) => {
    allowUnsavedQuit()

    if (assertBoolean(quit, 'quit')) app.quit()
  },
})
