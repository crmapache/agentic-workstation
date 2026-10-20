import { useMemo } from 'react'

import type { ClaudeState, Conversation } from '@shared/claude'
import type { Project } from '@shared/workspace'

import { stripItems } from './panel-tabs.utils'

/**
 * Полоса проекта целиком: разговоры и вкладки панели по порядку, что в ней выбрано и не
 * вкладка ли панели это. Выбранное в полосе одно - разговор или статистика.
 */
export const useProjectStrip = (
  project: Project | null,
  state: ClaudeState | undefined,
  conversations: readonly Conversation[],
) =>
  useMemo(() => {
    const path = project?.rootPath
    const panelTabs = state?.panelTabs.filter((tab) => tab.projectPath === path) ?? []
    const selectedId = (path && state?.activeByProject[path]) || null
    const selectedPanel = panelTabs.find((tab) => tab.id === selectedId) ?? null

    return {
      items: stripItems(conversations, panelTabs),
      selectedId,
      selectedPanel,
    }
  }, [project, state, conversations])
