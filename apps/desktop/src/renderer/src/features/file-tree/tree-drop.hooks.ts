import { useRef } from 'react'
import type { DragEvent } from 'react'

import type { FileMove, DroppedItem } from '@shared/file-ops'
import { DROPPED_BYTES_MAX } from '@shared/file-ops'
import type { Project } from '@shared/workspace'

import { pathForFile } from '../../lib/ipc'
import { joinRoot, isInsideAny } from '../../lib/path.utils'
import { IS_MAC } from '../../lib/platform'
import { readProjectPaths } from '../../lib/project-drag'
import { useFileActions } from './file-actions.hooks'
import { useFileTreeStore } from './file-tree.store'
import { dropKindOf, droppedTreePaths } from './file-tree.utils'
import { SPRING_OPEN_MS } from './FileTreeView/FileTreeView.constants'
import { itemOf, pastedMoves, dropDirectoryOf } from './FileTreeView/FileTreeView.utils'

/** Копия, а не перенос: ⌥ на маке, Ctrl на Windows - как в Finder и Проводнике. */
const copies = (event: DragEvent) => (IS_MAC ? event.altKey : event.ctrlKey)

/** Брошенные файлы с диска - путями, файлы без пути (картинка из браузера) - байтами. */
const droppedItems = async (files: readonly File[]): Promise<DroppedItem[]> =>
  Promise.all(
    files.map(async (file): Promise<DroppedItem> => {
      const path = pathForFile(file)

      return path
        ? { kind: 'path', path }
        : { kind: 'bytes', name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
    }),
  )

/**
 * Перетаскивание в дерево (ADR 0189): файлы и папки Finder и Проводника - копией в папку под
 * курсором; строки самого дерева - переносом через окно переноса с правкой ссылок, с ⌥ (Ctrl на
 * Windows) - копией. Папка под курсором подсвечена (у файла - его папка, мимо строк - корень),
 * свёрнутая раскрывается, если над ней задержаться. Чужое (текст со страницы) дерево не берёт.
 */
export const useTreeDrop = (project: Project, onMove: (moves: FileMove[]) => void) => {
  const actions = useFileActions(project)
  const projectId = project.id
  // dragenter и dragleave приходят и от каждой строки внутри: счёт держит «несут над деревом».
  const depth = useRef(0)
  const spring = useRef<{ path: string; timer: number } | null>(null)

  const stopSpring = () => {
    if (spring.current) window.clearTimeout(spring.current.timer)

    spring.current = null
  }

  const finish = () => {
    depth.current = 0
    stopSpring()
    useFileTreeStore.getState().setDropTarget(null)
  }

  // Над свёрнутой папкой задержались - раскрыть, как пружинные папки Finder.
  const springOpen = (path: string | null) => {
    if (spring.current?.path === path) return

    stopSpring()

    if (path === null) return

    const timer = window.setTimeout(() => {
      const tree = useFileTreeStore.getState()

      spring.current = null

      if (!tree.expandedByProject[projectId]?.includes(path)) tree.toggleDirectory(projectId, path)
    }, SPRING_OPEN_MS)

    spring.current = { path, timer }
  }

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (dropKindOf(event.dataTransfer.types)) depth.current += 1
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!dropKindOf(event.dataTransfer.types)) return

    depth.current -= 1

    if (depth.current <= 0) finish()
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    const kind = dropKindOf(event.dataTransfer.types)

    if (!kind) return

    event.preventDefault()
    event.dataTransfer.dropEffect = kind === 'files' || copies(event) ? 'copy' : 'move'

    const found = itemOf(event.target instanceof Element ? event.target : null)
    const collapsed = found?.row.getAttribute('aria-expanded') === 'false'

    useFileTreeStore
      .getState()
      .setDropTarget({ projectId, path: dropDirectoryOf(found?.item ?? null) })
    springOpen(found && collapsed ? found.item.path : null)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    const kind = dropKindOf(event.dataTransfer.types)

    if (!kind) return

    event.preventDefault()

    const found = itemOf(event.target instanceof Element ? event.target : null)
    const toDirectory = dropDirectoryOf(found?.item ?? null)
    // Всё из перетаскивания - сейчас: после обработчика браузер его опустошает.
    const paths = droppedTreePaths(readProjectPaths(event.dataTransfer))
    const files = Array.from(event.dataTransfer.files)

    finish()

    if (kind === 'files') return void dropFiles(files, toDirectory)
    if (copies(event)) {
      return actions.importFiles.mutate({
        toDirectory,
        items: paths.map((path) => ({ kind: 'path', path: joinRoot(project.rootPath, path) })),
      })
    }
    if (paths.some((path) => isInsideAny(toDirectory, [path]))) return actions.fail('intoItself')

    const moves = pastedMoves(paths, toDirectory)

    if (moves.length > 0) onMove(moves)
  }

  const dropFiles = async (files: readonly File[], toDirectory: string) => {
    // Файл без пути едет байтами через IPC - слишком большой не берём, а говорим почему.
    const fits = files.filter((file) => pathForFile(file) || file.size <= DROPPED_BYTES_MAX)

    if (fits.length < files.length) actions.fail('tooLarge')
    if (fits.length === 0) return

    try {
      actions.importFiles.mutate({ toDirectory, items: await droppedItems(fits) })
    } catch {
      actions.fail('failed')
    }
  }

  return { handleDragEnter, handleDragLeave, handleDragOver, handleDrop }
}
