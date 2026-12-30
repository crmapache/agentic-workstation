import { create } from 'zustand'

import type { ArtifactAccess } from '@shared/artifacts'

/** Какие страницы на полке: все, по доступу или убранные в корзину. */
export type ArtifactFilter = 'all' | ArtifactAccess | 'trash'

/** Ширина холста: по месту в окне или как на мониторе, планшете и телефоне. */
export type CanvasWidth = 'fit' | 'desktop' | 'tablet' | 'phone'

/** Полка одного проекта: что на ней открыто и как она сужена. */
export type ArtifactShelf = {
  /** Открытая страница; null - сама полка. */
  openId: string | null
  /** Открыть сразу с комментариями: номер просьбы, чтобы вторая подряд тоже сработала. */
  commentsAsk: number
  /** Какую версию открытой страницы смотрят; null - показанную, и новая встаёт на её место. */
  versionId: string | null
  /** Какой ширины открыт холст (ADR 0315). */
  width: CanvasWidth
  filter: ArtifactFilter
  query: string
}

type ArtifactsStore = {
  /** По папке проекта. */
  shelves: Record<string, ArtifactShelf>
  open: (projectPath: string, id: string, withComments?: boolean) => void
  close: (projectPath: string) => void
  /** Смотреть прежнюю версию, не возвращая её; null - снова показанную. */
  showVersion: (projectPath: string, versionId: string | null) => void
  /** Версию этой страницы вернули: где бы её ни смотрели, перед человеком снова показанная. */
  followCurrent: (id: string) => void
  setWidth: (projectPath: string, width: CanvasWidth) => void
  setFilter: (projectPath: string, filter: ArtifactFilter) => void
  setQuery: (projectPath: string, query: string) => void
}

export const EMPTY_SHELF: ArtifactShelf = {
  openId: null,
  commentsAsk: 0,
  versionId: null,
  width: 'fit',
  filter: 'all',
  query: '',
}

/**
 * Что показано на виде Artifacts, у каждого проекта своё (ADR 0282): вернулся в проект - стоит то, что
 * было. В state, а не в фиче: страницу открывают и из чата, и из уведомления.
 */
export const useArtifactsStore = create<ArtifactsStore>()((set, get) => {
  const change = (projectPath: string, next: (shelf: ArtifactShelf) => Partial<ArtifactShelf>) =>
    set(({ shelves }) => {
      const shelf = shelves[projectPath] ?? EMPTY_SHELF

      return { shelves: { ...shelves, [projectPath]: { ...shelf, ...next(shelf) } } }
    })

  return {
    shelves: {},
    open: (projectPath, openId, withComments = false) =>
      change(projectPath, ({ commentsAsk }) => ({
        openId,
        commentsAsk: withComments ? commentsAsk + 1 : 0,
        versionId: null,
      })),
    close: (projectPath) =>
      change(projectPath, () => ({ openId: null, commentsAsk: 0, versionId: null })),
    showVersion: (projectPath, versionId) => change(projectPath, () => ({ versionId })),
    followCurrent: (id) => {
      for (const [projectPath, { openId }] of Object.entries(get().shelves))
        if (openId === id) change(projectPath, () => ({ versionId: null }))
    },
    setWidth: (projectPath, width) => change(projectPath, () => ({ width })),
    setFilter: (projectPath, filter) => change(projectPath, () => ({ filter })),
    setQuery: (projectPath, query) => change(projectPath, () => ({ query })),
  }
})
