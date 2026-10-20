import { useMemo } from 'react'

import type { ClaudeState } from '@shared/claude'
import type { PanelTabKind } from '@shared/claude-panel-tabs'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'
import { useActiveProject } from '../../state/workspace.queries'
import { dressAll, summarize } from './achievements.utils'
import { STATS_READING_REFRESH_MS } from './stats.constants'

/**
 * Статистика машины для вкладки Statistics. Пока транскрипты читаются впервые - переспрос
 * каждые пару секунд: иначе карточка токенов стояла бы с «ничего не потрачено».
 */
export const useStatsView = (projectId: string | null, enabled = true) =>
  useQuery({
    queryKey: QUERY_KEYS.claudeStatsOf(projectId),
    queryFn: () => invoke('claudeStats:get', { projectId }),
    enabled,
    staleTime: Infinity,
    refetchInterval: (query) =>
      query.state.data?.tokensReading ? STATS_READING_REFRESH_MS : false,
  })

/** «27/46» для строки меню: ачивки, где взята хоть одна планка, из всех. */
export const useAchievementsCount = (projectId: string, enabled: boolean): string | null => {
  const { data } = useStatsView(projectId, enabled)

  return useMemo(() => {
    if (!data) return null

    const summary = summarize(dressAll(data.achievements))

    return `${summary.earned}/${summary.total}`
  }, [data])
}

/**
 * Книга изменилась - перечитать, если вкладка или строка меню на экране: React Query
 * перезапрашивает только то, на что смотрят. Цифры не едут с событием - книга за год
 * весит сотни килобайт, а смотрят её редко.
 */
export const useStatsSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('claudeStats:changed', () => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.claudeStats })
  })
}

/** Вкладки панели в полосе: открыть, закрыть, переставить. Ответ - состояние в кэш. */
export const usePanelTabActions = () => {
  const queryClient = useQueryClient()

  return useMemo(() => {
    const run = (request: Promise<ClaudeState>) =>
      request
        .then((state) => {
          queryClient.setQueryData(QUERY_KEYS.claudeState, state)

          return state
        })
        .catch((error: unknown) => {
          console.warn('[claude-code] вкладка панели:', error)

          return null
        })

    return {
      openPanelTab: (projectId: string, kind: PanelTabKind, key?: string) =>
        run(invoke('claude:openPanelTab', { projectId, kind, key })),
      closePanelTab: (projectId: string, tabId: string) =>
        run(invoke('claude:closePanelTab', { projectId, tabId })),
      moveStripUnit: (projectId: string, unitId: string, beforeId: string | null) =>
        run(invoke('claude:moveStripUnit', { projectId, unitId, beforeId })),
    }
  }, [queryClient])
}

/**
 * Сказали спасибо (сердечко под полем): звезда на GitHub или фраза для друзей - в книгу, у
 * ачивки «Thanks» планка на каждый способ. Чаевые не считаются: лестница, которую можно
 * пройти деньгами, - просьба о деньгах.
 */
export const useNoteThanks = () => {
  const project = useActiveProject()

  return (way: 'github' | 'share') => {
    if (!project) return

    invoke('claudeStats:noteThanks', { projectId: project.id, way }).catch((error: unknown) => {
      console.warn('[claude-code] спасибо не записалось в статистику:', error)
    })
  }
}
