import type { ArtifactCard, ArtifactsState, ArtifactWriting } from '@shared/artifacts'

import type { CanvasWidth, ArtifactShelf } from './artifacts.store'
import { EMPTY_SHELF } from './artifacts.store'

/** Страницы одного проекта: на полке, в корзине и те, что ИИ пишет сейчас. */
export const projectArtifacts = (
  state: ArtifactsState | undefined,
  projectPath: string,
): { items: ArtifactCard[]; trash: ArtifactCard[]; writings: ArtifactWriting[] } => {
  const own = state?.items.filter((card) => card.projects.includes(projectPath)) ?? []

  return {
    items: own.filter((card) => card.trashedAt === null),
    trash: own.filter((card) => card.trashedAt !== null),
    writings: state?.writings.filter((writing) => writing.projectPath === projectPath) ?? [],
  }
}

/** Страница, открытая в проекте. */
export type OpenedPage = {
  projectPath: string
  card: ArtifactCard
  commentsAsk: number
  /** Версия перед человеком: показанная или прежняя, которую он смотрит. */
  version: string
  width: CanvasWidth
}

/**
 * Страницы, открытые в проектах окна, - по одной на проект: их фреймы живут, пока открыт проект. Порядок -
 * по пути, а не по вкладкам: фрейм, который переставили в разметке, браузер загружает заново.
 */
export const openedPages = (
  state: ArtifactsState | undefined,
  shelves: Readonly<Record<string, ArtifactShelf>>,
  projectPaths: readonly string[],
): OpenedPage[] =>
  [...projectPaths].sort().flatMap((projectPath) => {
    const { openId, commentsAsk, versionId, width } = shelves[projectPath] ?? EMPTY_SHELF
    // Среди всех: из уведомления открывают и страницу проекта, которого на этом компьютере нет.
    const card = state?.items.find(({ id, trashedAt }) => id === openId && trashedAt === null)

    return card
      ? [{ projectPath, card, commentsAsk, version: versionId ?? card.version, width }]
      : []
  })
