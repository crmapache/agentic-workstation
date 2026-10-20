import type { Conversation } from '@shared/claude'
import type { PanelTab } from '@shared/claude-panel-tabs'

import type { StripItem } from './panel-tabs.types'

/**
 * Полоса проекта по порядку: группы разговоров, как их держит главный процесс, и вкладки
 * панели на своих местах (at - сколько единиц полосы левее). Вкладка панели - группа из одной
 * вкладки: её id и есть id группы.
 */
export const stripItems = (
  conversations: readonly Conversation[],
  panelTabs: readonly PanelTab[],
): StripItem[] => {
  const groups: StripItem[][] = []

  for (const conversation of conversations) {
    const item: StripItem = {
      kind: 'conversation',
      id: conversation.id,
      groupId: conversation.groupId,
      conversation,
    }
    const last = groups.at(-1)

    if (last?.[0]?.groupId === conversation.groupId) last.push(item)
    else groups.push([item])
  }

  for (const tab of [...panelTabs].sort((left, right) => left.at - right.at)) {
    groups.splice(Math.min(Math.max(0, tab.at), groups.length), 0, [
      { kind: 'panel', id: tab.id, groupId: tab.id, tab },
    ])
  }

  return groups.flat()
}

/** id вкладок полосы проекта по порядку - из состояния целиком (после перестановки). */
export const stripIdsOf = (
  conversations: readonly Conversation[],
  panelTabs: readonly PanelTab[],
  projectPath: string,
): string[] =>
  stripItems(
    conversations.filter((conversation) => conversation.projectPath === projectPath),
    panelTabs.filter((tab) => tab.projectPath === projectPath),
  ).map((item) => item.id)
