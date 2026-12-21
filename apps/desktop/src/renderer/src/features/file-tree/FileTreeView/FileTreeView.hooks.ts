import { useState } from 'react'
import type { MouseEvent, KeyboardEvent } from 'react'

import type { FileMove, FileClipboard } from '@shared/file-ops'

import { openWhenReleased } from '@agentic-workstation/ui/Popover.utils'

import { useFavorites, useSetFavorite } from '../favorites.queries'
import { useFileActions } from '../file-actions.hooks'
import { focusBesideMarks } from '../file-effects'
import { ROW_ADDRESS } from '../file-tree.constants'
import { useFileTreeStore } from '../file-tree.store'
import type { TreeItem, TreePlace, TreeTarget } from '../file-tree.types'
import { rowsOf, rangeOf, addressOf } from '../file-tree.utils'
import { selectionOf, useTreeSelectionStore } from '../tree-selection.store'
import { invoke } from '../../../lib/ipc'
import { withMacKeys } from '../../../lib/keys'
import { isInsideAny } from '../../../lib/path.utils'
import { useRevealInFolder } from '../../../state/reveal.hooks'
import { useSelectionStore } from '../../../state/selection.store'
import { ROOT_TARGET } from './FileTreeView.constants'
import type { TreeStep, TreeDialog, TreeCommand, TreeMenuTarget } from './FileTreeView.types'
import {
  allows,
  itemOf,
  targetOf,
  treeStep,
  stepIndex,
  directoryOf,
  pastedMoves,
  treeShortcut,
} from './FileTreeView.utils'

/**
 * Действия дерева проекта - одни и те же из меню и с клавиатуры: какое окно открыть, что
 * положить в системный буфер, куда вставить. Вставка вырезанного из этого же проекта - окно
 * переноса (с правкой ссылок), в ту же папку - ничего; всё остальное (файлы из Finder и
 * Проводника, скопированное, картинка) вставляет главный процесс (ADR 0189).
 * Действия у дерева файлов и у избранного (ADR 0266) одни.
 */
export const useTreeCommands = (place: TreePlace) => {
  const { id: projectId, treeId } = place
  const [menu, setMenu] = useState<TreeMenuTarget>(null)
  const [dialog, setDialog] = useState<TreeDialog>(null)
  const actions = useFileActions(place)
  const { data: favorites } = useFavorites(projectId)
  const { mutate: setFavorite } = useSetFavorite(projectId)
  const openHistory = useSelectionStore((state) => state.openHistory)
  const reveal = useRevealInFolder(projectId)

  const paste = async (at: TreeItem) => {
    const directory = directoryOf(at)
    let board: FileClipboard

    try {
      board = await invoke('files:clipboard', { projectId })
    } catch {
      return actions.fail('failed')
    }

    // В буфере уже не вырезанное деревом - бледность строк врёт.
    if (!board.cut) useFileTreeStore.getState().setCut(null)
    if (board.files.length === 0 && !board.image) return actions.fail('empty')

    const inside = board.files.filter((path) => path !== null)

    if (!board.cut || inside.length < board.files.length) return actions.paste.mutate(directory)
    if (inside.some((path) => isInsideAny(directory, [path]))) return actions.fail('intoItself')

    const moves = pastedMoves(inside, directory)

    if (moves.length > 0) return setDialog({ kind: 'move', moves, label: 'paste' })

    useFileTreeStore.getState().setCut(null)
  }

  const isMarked = (path: string) =>
    favorites?.entries.some(({ relativePath }) => relativePath === path) ?? false

  const mark = (paths: string[], favorite: boolean) =>
    setFavorite({ paths, favorite }, { onError: () => actions.fail('failed') })

  const commands: Record<TreeCommand, (target: TreeTarget) => void> = {
    newFile: ({ at }) => setDialog({ kind: 'create', parent: directoryOf(at), entry: 'file' }),
    newFolder: ({ at }) =>
      setDialog({ kind: 'create', parent: directoryOf(at), entry: 'directory' }),
    cut: ({ paths }) => void actions.toClipboard(paths, 'cut'),
    copy: ({ paths }) => void actions.toClipboard(paths, 'copy'),
    paste: ({ at }) => void paste(at),
    duplicate: ({ paths }) => actions.duplicate.mutate(paths),
    copyPath: ({ at, paths }) => void actions.copyPath(paths.length > 0 ? paths : [at.path]),
    reveal: ({ at }) => reveal(at.path),
    rename: ({ at }) => setDialog({ kind: 'rename', item: at }),
    trash: ({ at, paths }) =>
      setDialog({ kind: 'trash', paths, isDirectory: paths.length === 1 && at.isDirectory }),
    history: ({ at }) => openHistory(projectId, at.path),
    favorite: ({ picked }) => mark(picked, true),
    unfavorite: ({ picked }) => {
      // Строка уйдёт из избранного - фокус на соседней, как после корзины. В дереве файлов она
      // остаётся на месте.
      if (treeId !== projectId) focusBesideMarks(treeId, picked)

      mark(picked, false)
    },
  }

  const isAllowed = (command: TreeCommand, target: TreeTarget) => allows(command, target, isMarked)

  const run = (command: TreeCommand, target: TreeTarget) => {
    if (isAllowed(command, target)) commands[command](target)
  }

  // Окно закрылось - клавиши снова дереву: без этого фокус оставался на странице, и ⌘Z после
  // отмены переименования уже не доходил.
  const closeDialog = () => {
    setDialog(null)
    useTreeSelectionStore.getState().refocus(treeId)
  }

  /** Строки, брошенные мышью в папку, - то же окно переноса, что у вставки вырезанного. */
  const moveDropped = (moves: FileMove[]) => setDialog({ kind: 'move', moves, label: 'move' })

  return { menu, setMenu, dialog, closeDialog, isAllowed, run, moveDropped, revert: actions.revert }
}

/**
 * Ход по строкам, как в Finder и WebStorm: ↑↓ - соседняя строка, → - раскрыть папку и войти в
 * неё, ← - свернуть или выйти к родителю, Home и End - края; с ⇧ - выделение растягивается.
 * Фокус ведёт выделение за собой.
 */
const stepFocus = (
  treeId: string,
  container: HTMLElement,
  focused: TreeItem | null,
  step: TreeStep,
) => {
  const rows = rowsOf(container)
  const addresses = rows.map(addressOf)
  const at = focused ? addresses.indexOf(focused.row) : -1
  const expanded = rows[at]?.getAttribute('aria-expanded') === 'true'
  const picked = useTreeSelectionStore.getState()

  // → у свёрнутой папки раскрывает её, ← у раскрытой - сворачивает; строка остаётся та же.
  if (
    focused?.isDirectory &&
    ((step.to === 'right' && !expanded) || (step.to === 'left' && expanded))
  ) {
    useFileTreeStore.getState().toggleDirectory(treeId, focused.row)

    if (expanded) picked.collapsed(treeId, focused.row)

    return
  }

  const next = stepIndex(step.to, at, addresses)
  const row = next === null ? undefined : addresses[next]

  if (next === null || row === undefined) return
  if (step.extend) {
    picked.select(treeId, rangeOf(addresses, selectionOf(treeId).anchor, row), {
      lead: row,
      keepAnchor: true,
    })
  } else {
    picked.select(treeId, [row])
  }

  rows[next]?.focus()
}

/**
 * Клавиши и мышь дерева - одним обработчиком на всё дерево, а не в каждой строке: над чем
 * действие - выделенный набор, если строка под фокусом в нём, иначе она сама; пустое место -
 * корень проекта. У избранного (treeId - не id проекта) корня нет: на пустом месте делать нечего.
 */
export const useTreeInput = (
  treeId: string,
  hasRoot: boolean,
  commands: Pick<ReturnType<typeof useTreeCommands>, 'isAllowed' | 'run' | 'revert' | 'setMenu'>,
  rootAnchor: HTMLElement | null,
  setPoint: (point: { left: number; top: number }) => void,
) => {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const container = event.currentTarget
    const stroke = withMacKeys(event)
    const focused = itemOf(document.activeElement)?.item ?? null
    const step = treeStep(stroke)

    if (step) {
      event.preventDefault()

      return stepFocus(treeId, container, focused, step)
    }

    const action = treeShortcut(stroke)
    const picked = useTreeSelectionStore.getState()
    const { paths } = selectionOf(treeId)

    if (!action) return
    if (action === 'undo' || action === 'redo') {
      event.preventDefault()

      return void commands.revert(action)
    }
    if (action === 'selectAll') {
      const all = rowsOf(container).map(addressOf)

      event.preventDefault()

      // Ведущая - строка под фокусом, а с пустого места - первая: иначе ⌘C после ⌘A не над чем.
      return picked.select(treeId, all, {
        lead: focused?.row ?? all[0] ?? null,
        keepAnchor: true,
        focus: true,
      })
    }
    if (action === 'deselect') {
      if (paths.length > 1 && focused) picked.select(treeId, [focused.row])

      return
    }

    const target = targetOf(paths, focused)

    if ((!focused && !hasRoot) || !commands.isAllowed(action, target)) return

    event.preventDefault()
    commands.run(action, target)
  }

  // Нажатие мимо строк - корень проекта, как пустое место окна Finder: выделение снято. Полоса
  // прокрутки - не пустое место.
  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const { currentTarget, target, nativeEvent } = event

    if (itemOf(target instanceof Element ? target : null)) return
    if (nativeEvent.offsetX >= currentTarget.clientWidth) return

    useTreeSelectionStore.getState().clear(treeId)
  }

  const handleContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault()

    const found = itemOf(event.target instanceof Element ? event.target : null)
    const picked = useTreeSelectionStore.getState()

    if (found) {
      const { item, row } = found

      // Правая кнопка мимо выделенного - выделяет строку, по выделенному - берёт весь набор.
      // Фокус - строке (у «Empty folder» - её папке): клавиши после меню идут туда же.
      if (!selectionOf(treeId).paths.includes(item.row)) {
        picked.select(treeId, [item.row], { focus: true })
      } else if (row.hasAttribute(ROW_ADDRESS)) {
        row.focus()
      }

      const target = targetOf(selectionOf(treeId).paths, item)

      return openWhenReleased(event.nativeEvent, () => commands.setMenu({ target, anchor: row }))
    }

    picked.clear(treeId)

    if (!hasRoot) return

    const box = event.currentTarget.getBoundingClientRect()

    setPoint({
      left: event.clientX - box.left + event.currentTarget.scrollLeft,
      top: event.clientY - box.top + event.currentTarget.scrollTop,
    })
    openWhenReleased(
      event.nativeEvent,
      () => rootAnchor && commands.setMenu({ target: ROOT_TARGET, anchor: rootAnchor }),
    )
  }

  return { handleKeyDown, handleMouseDown, handleContextMenu }
}
