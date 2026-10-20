import { useRef, useCallback } from 'react'

import { isPanelTabId } from '@shared/claude-panel-tabs'

import { invoke } from '../../lib/ipc'
import { ACTIVITY_REPORT_MS } from './stats.constants'

/**
 * Рука на клавиатуре, мыши или колесе в панели - время в панели, которого главный процесс
 * сам не видит. Сообщается не чаще раза в полминуты: книга считает по минутам и между
 * отметками ничего нового не услышит. Разговор - выбранная вкладка, если это разговор.
 */
export const useStatsActivity = (projectId: string | null, selectedId: string | null) => {
  const lastReported = useRef(0)

  return useCallback(() => {
    const now = Date.now()

    if (!projectId || now - lastReported.current < ACTIVITY_REPORT_MS) return

    lastReported.current = now

    const conversationId = selectedId && !isPanelTabId(selectedId) ? selectedId : null

    invoke('claudeStats:activity', { projectId, conversationId }).catch((error: unknown) => {
      console.warn('[claude-code] время в панели не сообщено:', error)
    })
  }, [projectId, selectedId])
}
