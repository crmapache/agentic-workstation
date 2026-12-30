import type { ArtifactAsk, ArtifactCard, ArtifactAccess } from '@shared/artifacts'
import type { WorkspaceState } from '@shared/workspace'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { EMPTY_SHELF, useArtifactsStore } from './artifacts.store'
import { openedPages, projectArtifacts } from './artifacts.utils'
import { useLayoutStore } from './layout.store'
import { QUERY_KEYS } from './query-keys'
import { useWorkspace, useActiveProject } from './workspace.queries'

/** Артефакты всех проектов (ADR 0278). Человеку показывают полку проекта - useProjectArtifacts. */
export const useArtifacts = () =>
  useQuery({
    queryKey: QUERY_KEYS.artifacts,
    queryFn: () => invoke('artifacts:state'),
    staleTime: Infinity,
  })

/** Полка открытого проекта (ADR 0282): его страницы, те, что ИИ пишет ему сейчас, и что на ней открыто. */
export const useProjectArtifacts = () => {
  const { data } = useArtifacts()
  const projectPath = useActiveProject()?.rootPath ?? ''
  const shelf = useArtifactsStore((state) => state.shelves[projectPath] ?? EMPTY_SHELF)

  return {
    ...projectArtifacts(data, projectPath),
    isReady: data?.isReady ?? false,
    projectPath,
    shelf,
  }
}

/** Открытые страницы всех проектов окна и та из них, что перед человеком: страница активного проекта. */
export const useOpenedPages = () => {
  const { data } = useArtifacts()
  const { data: workspace } = useWorkspace()
  const shelves = useArtifactsStore((state) => state.shelves)
  const pages = openedPages(
    data,
    shelves,
    workspace?.projects.map(({ rootPath }) => rootPath) ?? [],
  )
  const activePath = useActiveProject()?.rootPath

  return { pages, shown: pages.find(({ projectPath }) => projectPath === activePath) ?? null }
}

/** Один артефакт с любой полки; его нет (удалён или ещё не приехал) - null. */
export const useArtifact = (id: string): ArtifactCard | null => {
  const { data } = useArtifacts()

  return data?.items.find((item) => item.id === id) ?? null
}

/** Версии артефакта, новые первыми: список свежий после каждого сохранения и возврата. */
export const useArtifactVersions = ({ id, version }: Pick<ArtifactCard, 'id' | 'version'>) =>
  useQuery({
    queryKey: QUERY_KEYS.artifactVersions(id, version),
    queryFn: () => invoke('artifacts:versions', { id }),
    placeholderData: (previous) => previous,
  })

/** Подписка артефактов, одна на окно: полка - в кэш, просьба открыть страницу - на вид. */
export const useArtifactsSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('artifacts:changed', (state) => {
    queryClient.setQueryData(QUERY_KEYS.artifacts, state)
  })
  // Проект страницы главный процесс уже открыл; нет его здесь - страница встаёт там, где человек.
  useIpcEvent('artifacts:reveal', ({ id, comments, projectPath }) => {
    const workspace = queryClient.getQueryData<WorkspaceState>(QUERY_KEYS.workspace)
    const active = workspace?.projects.find(({ id }) => id === workspace.activeProjectId)
    const path = projectPath ?? active?.rootPath
    if (path) showArtifact(path, id, comments)
  })
}

const showArtifact = (projectPath: string, id: string, withComments = false) => {
  useArtifactsStore.getState().open(projectPath, id, withComments)
  useLayoutStore.getState().showMainView('artifacts')
}

/**
 * Показать страницу из чата на виде Artifacts. Страница другого проекта открывается в нём: туда ведёт
 * главный процесс и отвечает событием artifacts:reveal.
 */
export const useOpenArtifact = () => {
  const projectPath = useActiveProject()?.rootPath ?? ''

  return ({ id, projects }: ArtifactCard) => {
    if (projects.includes(projectPath)) showArtifact(projectPath, id)
    else void invoke('artifacts:open', { id })
  }
}

/** Действия над артефактами: свежее состояние приходит событием, поэтому ответов они не несут. */
export const artifactActions = {
  write: (ask: ArtifactAsk) => invoke('artifacts:write', ask),
  retryWriting: (id: string) => invoke('artifacts:retryWriting', { id }),
  dropWriting: (id: string) => invoke('artifacts:dropWriting', { id }),
  setPalette: (id: string, palette: string) => invoke('artifacts:setPalette', { id, palette }),
  duplicate: (id: string) => invoke('artifacts:duplicate', { id }),
  /** Открыть в браузере показанную версию (null) или ту, что смотрят; false - байтов здесь ещё нет. */
  openInBrowser: (id: string, version: string | null) =>
    invoke('artifacts:openInBrowser', { id, version }),
  trash: (ids: string[]) => invoke('artifacts:trash', { ids }),
  untrash: (ids: string[]) => invoke('artifacts:untrash', { ids }),
  /** Навсегда, мимо корзины или из неё. */
  erase: (ids: string[]) => invoke('artifacts:erase', { ids }),
  restore: (id: string, version: string) => invoke('artifacts:restore', { id, version }),
  /** Отпустить правку агента к гостям: по ссылке - то же, что здесь. */
  updateLink: (id: string) => invoke('artifacts:updateLink', { id }),
  share: (id: string, access: ArtifactAccess, guests: boolean) =>
    invoke('artifacts:share', { id, access, guests }),
}
