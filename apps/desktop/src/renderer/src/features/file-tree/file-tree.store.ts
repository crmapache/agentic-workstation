import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { isInsideAny, movedPathOf } from '../../lib/path.utils'
import { ancestorPaths, movedExpanded, withoutExpanded } from './file-tree.utils'

const FILE_TREE_STORAGE_KEY = 'agentic-workstation.file-tree.v1'

/** Последняя просьба показать строку в дереве. Номер растёт на каждую - даже на ту же строку. */
type RevealRequest = {
  treeId: string
  row: string
  serial: number
}

type FileTreeStore = {
  /** Раскрытые папки каждого дерева: адреса строк, у дерева проекта - пути от корня. */
  expandedByProject: Record<string, string[]>
  revealed: RevealRequest | null
  toggleDirectory: (treeId: string, row: string) => void
  /**
   * Показать файл или папку в дереве: раскрыть все папки над ним и попросить строку
   * прокрутиться к себе. Выбрали не в дереве (поиском, ссылкой в ленте), а видно
   * должно быть. expand - раскрыть и саму папку: показать папку - показать, что в ней.
   */
  revealPath: (treeId: string, row: string, options?: RevealOptions) => void
  /** Свернуть все папки дерева (Collapse All). */
  collapseAll: (treeId: string) => void
  cut: TreeCut | null
  setCut: (cut: TreeCut | null) => void
  /** Куда бросят перетаскиваемое: папка под курсором ('' - корень); null - ничего не несут. */
  dropTarget: DropTarget | null
  setDropTarget: (target: DropTarget | null) => void
  /** Перенесли или переименовали: раскрытое и вырезанное смотрят на новое место. */
  moved: (treeId: string, from: string, to: string) => void
  /** Убрали в корзину: забыть раскрытое внутри и вырезанное с ним. */
  removed: (treeId: string, path: string) => void
}

type RevealOptions = { expand?: boolean }

/**
 * Вырезанное в дереве (⌘X): сами файлы лежат в системном буфере (ADR 0189), а здесь - только
 * чтобы строки были бледнее до вставки, как в Finder и WebStorm.
 */
export type TreeCut = { projectId: string; paths: string[] }

/** Папка проекта, над которой держат перетаскиваемое. */
export type DropTarget = { projectId: string; path: string }

/**
 * Какие папки раскрыты в дереве. Нужно только дереву, поэтому живёт в его фиче. Дерево проекта
 * зовётся id проекта, его избранное - favoritesTreeId: раскрытое у них разное (ADR 0266). Пути from,
 * to и убранного - от корня проекта, для обоих деревьев одни.
 */
export const useFileTreeStore = create<FileTreeStore>()(
  persist(
    (set) => ({
      expandedByProject: {},
      revealed: null,
      toggleDirectory: (treeId, row) =>
        set((state) => {
          const expanded = state.expandedByProject[treeId] ?? []
          const next = expanded.includes(row)
            ? expanded.filter((path) => path !== row)
            : [...expanded, row]

          return { expandedByProject: { ...state.expandedByProject, [treeId]: next } }
        }),
      revealPath: (treeId, row, options) =>
        set((state) => {
          const expanded = state.expandedByProject[treeId] ?? []
          const wanted = ancestorPaths(row)

          // Корень проекта ('') - не строка дерева, раскрывать нечего.
          if (options?.expand && row) wanted.push(row)

          const missing = wanted.filter((path) => !expanded.includes(path))

          return {
            expandedByProject: {
              ...state.expandedByProject,
              [treeId]: [...expanded, ...missing],
            },
            revealed: { treeId, row, serial: (state.revealed?.serial ?? 0) + 1 },
          }
        }),
      collapseAll: (treeId) =>
        set((state) => ({ expandedByProject: { ...state.expandedByProject, [treeId]: [] } })),
      cut: null,
      setCut: (cut) => set({ cut }),
      dropTarget: null,
      setDropTarget: (dropTarget) =>
        set((state) =>
          state.dropTarget?.projectId === dropTarget?.projectId &&
          state.dropTarget?.path === dropTarget?.path
            ? {}
            : { dropTarget },
        ),
      moved: (treeId, from, to) =>
        set((state) => ({
          expandedByProject: {
            ...state.expandedByProject,
            [treeId]: movedExpanded(state.expandedByProject[treeId] ?? [], from, to),
          },
          cut:
            state.cut?.projectId === treeId
              ? { ...state.cut, paths: state.cut.paths.map((path) => movedPathOf(path, from, to)) }
              : state.cut,
        })),
      removed: (treeId, path) =>
        set((state) => ({
          expandedByProject: {
            ...state.expandedByProject,
            [treeId]: withoutExpanded(state.expandedByProject[treeId] ?? [], path),
          },
          cut:
            state.cut?.projectId === treeId
              ? { ...state.cut, paths: state.cut.paths.filter((cut) => !isInsideAny(cut, [path])) }
              : state.cut,
        })),
    }),
    // Просьба показать файл и вырезанное - события этого запуска, переживать перезапуск им незачем.
    {
      name: FILE_TREE_STORAGE_KEY,
      partialize: ({ expandedByProject }) => ({ expandedByProject }),
    },
  ),
)

export const useIsExpanded = (treeId: string, row: string) =>
  useFileTreeStore((state) => state.expandedByProject[treeId]?.includes(row) ?? false)

/** Номер последней просьбы показать именно эту строку; 0 - такой просьбы не было. */
export const useRevealSerial = (treeId: string, row: string) =>
  useFileTreeStore((state) =>
    state.revealed?.treeId === treeId && state.revealed.row === row ? state.revealed.serial : 0,
  )

/** Вырезан ли путь в буфер: строка тогда бледнее, как в Finder и WebStorm. */
export const useIsCut = (projectId: string, relativePath: string) =>
  useFileTreeStore(
    (state) => state.cut?.projectId === projectId && state.cut.paths.includes(relativePath),
  )

/** Сюда ли бросят перетаскиваемое: строка папки (или дерево целиком для корня) подсвечена. */
export const useIsDropTarget = (projectId: string, relativePath: string) =>
  useFileTreeStore(
    (state) => state.dropTarget?.projectId === projectId && state.dropTarget.path === relativePath,
  )
