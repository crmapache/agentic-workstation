import { create } from 'zustand'

import { isInsideAny, movedPathOf } from '../../lib/path.utils'
import type { TreeSelection } from './file-tree.types'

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
  focusWanted: { projectId: string; path: string } | null
  select: (projectId: string, paths: readonly string[], options?: SelectOptions) => void
  /** ⌘-клик: строку в набор или из набора; ведущая и опора - она. */
  toggle: (projectId: string, path: string) => void
  clear: (projectId: string) => void
  /**
   * Вернуть фокус ведущей строке, а без неё - самому дереву (корню): окно поверх дерева
   * закрылось, клавиши - снова дереву.
   */
  refocus: (projectId: string) => void
  focusTaken: () => void
  /** Папку свернули: выделенное внутри скрылось - выделенной становится она сама. */
  collapsed: (projectId: string, folder: string) => void
  moved: (projectId: string, from: string, to: string) => void
  removed: (projectId: string, path: string) => void
}

const update = (
  state: TreeSelectionStore,
  projectId: string,
  change: (selection: TreeSelection) => TreeSelection,
) => ({
  byProject: { ...state.byProject, [projectId]: change(state.byProject[projectId] ?? EMPTY) },
})

/**
 * Выделение строк дерева (ADR 0189): одна сущность на проект, не на окно - у каждого проекта
 * своё, как раскрытые папки. Только этого запуска: переживать перезапуск ему незачем.
 */
export const useTreeSelectionStore = create<TreeSelectionStore>()((set) => ({
  byProject: {},
  focusWanted: null,
  select: (projectId, paths, options = {}) =>
    set((state) => {
      const lead = options.lead === undefined ? (paths[0] ?? null) : options.lead

      return {
        ...update(state, projectId, (selection) => ({
          paths: [...new Set(paths)],
          lead,
          anchor: options.keepAnchor ? (selection.anchor ?? lead) : lead,
        })),
        focusWanted: options.focus && lead !== null ? { projectId, path: lead } : state.focusWanted,
      }
    }),
  toggle: (projectId, path) =>
    set((state) => {
      const { paths } = state.byProject[projectId] ?? EMPTY

      if (!paths.includes(path)) {
        return update(state, projectId, () => ({
          paths: [...paths, path],
          lead: path,
          anchor: path,
        }))
      }

      // Снятая строка не остаётся ведущей: ⌘C после неё ушёл бы ей, а не выделенному набору.
      const rest = paths.filter((picked) => picked !== path)
      const lead = rest.at(-1) ?? null

      return {
        ...update(state, projectId, () => ({ paths: rest, lead, anchor: lead })),
        focusWanted: lead === null ? state.focusWanted : { projectId, path: lead },
      }
    }),
  clear: (projectId) => set((state) => update(state, projectId, () => EMPTY)),
  refocus: (projectId) =>
    set((state) => ({
      focusWanted: { projectId, path: state.byProject[projectId]?.lead ?? ROOT_FOCUS },
    })),
  focusTaken: () => set({ focusWanted: null }),
  collapsed: (projectId, folder) =>
    set((state) =>
      update(state, projectId, (selection) => {
        const hidden = (path: string) => path.startsWith(`${folder}/`)

        if (!selection.paths.some(hidden) && !(selection.lead && hidden(selection.lead))) {
          return selection
        }

        const paths = [...new Set(selection.paths.map((path) => (hidden(path) ? folder : path)))]
        const lead = selection.lead && hidden(selection.lead) ? folder : selection.lead

        return { paths, lead, anchor: lead }
      }),
    ),
  moved: (projectId, from, to) =>
    set((state) =>
      update(state, projectId, ({ paths, lead, anchor }) => ({
        paths: paths.map((path) => movedPathOf(path, from, to)),
        lead: lead === null ? null : movedPathOf(lead, from, to),
        anchor: anchor === null ? null : movedPathOf(anchor, from, to),
      })),
    ),
  removed: (projectId, gone) =>
    set((state) =>
      update(state, projectId, ({ paths, lead, anchor }) => ({
        paths: paths.filter((path) => !isInsideAny(path, [gone])),
        lead: lead !== null && isInsideAny(lead, [gone]) ? null : lead,
        anchor: anchor !== null && isInsideAny(anchor, [gone]) ? null : anchor,
      })),
    ),
}))

/** Выделение проекта; ничего не выделено - пустое. */
export const selectionOf = (projectId: string): TreeSelection =>
  useTreeSelectionStore.getState().byProject[projectId] ?? EMPTY

export const useIsPicked = (projectId: string, path: string) =>
  useTreeSelectionStore((state) => state.byProject[projectId]?.paths.includes(path) ?? false)

export const useIsLead = (projectId: string, path: string) =>
  useTreeSelectionStore((state) => state.byProject[projectId]?.lead === path)

/** Есть ли ведущая строка: нет - Tab входит в дерево на первой строке. */
export const useHasLead = (projectId: string) =>
  useTreeSelectionStore((state) => (state.byProject[projectId]?.lead ?? null) !== null)

export const useWantsFocus = (projectId: string, path: string) =>
  useTreeSelectionStore(
    (state) => state.focusWanted?.projectId === projectId && state.focusWanted.path === path,
  )
