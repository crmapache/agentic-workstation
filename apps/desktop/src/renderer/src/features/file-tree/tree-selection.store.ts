import { create } from 'zustand'

import type { TreeSelection } from './file-tree.types'
import { movedRow, rootRowOf, isRowInside } from './tree-rows.utils'

const EMPTY: TreeSelection = { paths: [], lead: null, anchor: null }

/** Путь в просьбе о фокусе, когда фокус нужен самому дереву (пустому месту - корню проекта). */
export const ROOT_FOCUS = ''

type SelectOptions = {
  /** Ведущая строка; по умолчанию - первая из набора. */
  lead?: string | null
  /** Опора диапазона остаётся прежней: ⇧-клик и ⇧-стрелки растягивают от неё. */
  keepAnchor?: boolean
  /** Отдать ведущей строке фокус, когда она появится (вставленное ещё читается с диска). */
  focus?: boolean
}

type TreeSelectionStore = {
  byProject: Record<string, TreeSelection>
  /** Строка, которая возьмёт фокус, как только встанет на страницу. */
  focusWanted: { treeId: string; path: string } | null
  select: (treeId: string, paths: readonly string[], options?: SelectOptions) => void
  /** ⌘-клик: строку в набор или из набора; ведущая и опора - она. */
  toggle: (treeId: string, path: string) => void
  clear: (treeId: string) => void
  /**
   * Вернуть фокус ведущей строке, а без неё - самому дереву (корню): окно поверх дерева
   * закрылось, клавиши - снова дереву.
   */
  refocus: (treeId: string) => void
  focusTaken: () => void
  /** Папку свернули: выделенное внутри скрылось - выделенной становится она сама. */
  collapsed: (treeId: string, folder: string) => void
  moved: (treeId: string, from: string, to: string) => void
  removed: (treeId: string, path: string) => void
  /**
   * В избранном остались только эти отметки (адреса): выделенное в снятых забыть - иначе действие
   * над набором задело бы и файл, которого в списке уже не видно.
   */
  keepFavorites: (treeId: string, roots: readonly string[]) => void
}

/** Выделение без ушедших строк. */
const without =
  (gone: (row: string) => boolean) =>
  ({ paths, lead, anchor }: TreeSelection): TreeSelection => ({
    paths: paths.filter((row) => !gone(row)),
    lead: lead !== null && gone(lead) ? null : lead,
    anchor: anchor !== null && gone(anchor) ? null : anchor,
  })

const update = (
  state: TreeSelectionStore,
  treeId: string,
  change: (selection: TreeSelection) => TreeSelection,
) => ({
  byProject: { ...state.byProject, [treeId]: change(state.byProject[treeId] ?? EMPTY) },
})

/**
 * Выделение строк дерева (ADR 0189): у каждого проекта своё, как раскрытые папки, а у его
 * избранного - ещё одно (ADR 0266). Только этого запуска: переживать перезапуск ему незачем.
 */
export const useTreeSelectionStore = create<TreeSelectionStore>()((set) => ({
  byProject: {},
  focusWanted: null,
  select: (treeId, paths, options = {}) =>
    set((state) => {
      const lead = options.lead === undefined ? (paths[0] ?? null) : options.lead

      return {
        ...update(state, treeId, (selection) => ({
          paths: [...new Set(paths)],
          lead,
          anchor: options.keepAnchor ? (selection.anchor ?? lead) : lead,
        })),
        focusWanted: options.focus && lead !== null ? { treeId, path: lead } : state.focusWanted,
      }
    }),
  toggle: (treeId, path) =>
    set((state) => {
      const { paths } = state.byProject[treeId] ?? EMPTY

      if (!paths.includes(path)) {
        return update(state, treeId, () => ({
          paths: [...paths, path],
          lead: path,
          anchor: path,
        }))
      }

      // Снятая строка не остаётся ведущей: ⌘C после неё ушёл бы ей, а не выделенному набору.
      const rest = paths.filter((picked) => picked !== path)
      const lead = rest.at(-1) ?? null

      return {
        ...update(state, treeId, () => ({ paths: rest, lead, anchor: lead })),
        focusWanted: lead === null ? state.focusWanted : { treeId, path: lead },
      }
    }),
  clear: (treeId) => set((state) => update(state, treeId, () => EMPTY)),
  refocus: (treeId) =>
    set((state) => ({
      focusWanted: { treeId, path: state.byProject[treeId]?.lead ?? ROOT_FOCUS },
    })),
  focusTaken: () => set({ focusWanted: null }),
  collapsed: (treeId, folder) =>
    set((state) =>
      update(state, treeId, (selection) => {
        const hidden = (path: string) => path.startsWith(`${folder}/`)

        if (!selection.paths.some(hidden) && !(selection.lead && hidden(selection.lead))) {
          return selection
        }

        const paths = [...new Set(selection.paths.map((path) => (hidden(path) ? folder : path)))]
        const lead = selection.lead && hidden(selection.lead) ? folder : selection.lead

        return { paths, lead, anchor: lead }
      }),
    ),
  moved: (treeId, from, to) =>
    set((state) =>
      update(state, treeId, ({ paths, lead, anchor }) => ({
        paths: paths.map((row) => movedRow(row, from, to)).filter((row) => row !== null),
        lead: lead === null ? null : movedRow(lead, from, to),
        anchor: anchor === null ? null : movedRow(anchor, from, to),
      })),
    ),
  removed: (treeId, path) =>
    set((state) =>
      update(
        state,
        treeId,
        without((row) => isRowInside(row, [path])),
      ),
    ),
  keepFavorites: (treeId, roots) =>
    set((state) =>
      update(
        state,
        treeId,
        without((row) => !roots.includes(rootRowOf(row))),
      ),
    ),
}))

/** Выделение дерева; ничего не выделено - пустое. */
export const selectionOf = (treeId: string): TreeSelection =>
  useTreeSelectionStore.getState().byProject[treeId] ?? EMPTY

export const useIsPicked = (treeId: string, path: string) =>
  useTreeSelectionStore((state) => state.byProject[treeId]?.paths.includes(path) ?? false)

export const useIsLead = (treeId: string, path: string) =>
  useTreeSelectionStore((state) => state.byProject[treeId]?.lead === path)

/** Есть ли ведущая строка: нет - Tab входит в дерево на первой строке. */
export const useHasLead = (treeId: string) =>
  useTreeSelectionStore((state) => (state.byProject[treeId]?.lead ?? null) !== null)

export const useWantsFocus = (treeId: string, path: string) =>
  useTreeSelectionStore(
    (state) => state.focusWanted?.treeId === treeId && state.focusWanted.path === path,
  )
