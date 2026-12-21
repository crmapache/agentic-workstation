import type { RefObject } from 'react'
import { useRef, useEffect, useLayoutEffect } from 'react'

import type { TrackerProject } from '@shared/tracker'

import { useIpcEvent } from '../../lib/ipc.hooks'
import { useLayoutStore } from '../../state/layout.store'
import { REVEAL_LIGHT_MS } from './tracker.constants'
import { useTrackerStore } from './tracker.store'
import type { TrackerReveal } from './tracker.types'
import { findNode } from './tracker.utils'

/**
 * Окно карточки по кнопке уведомления (ADR 0243): главный процесс уже открыл проект карточки
 * вкладкой, окну - вид трекера, вкладка проекта трекера с карточкой, её место на доске и окно
 * самой карточки. Подписка одна на окно (MainProcessSync).
 */
export const useTrackerRevealSync = () => {
  useIpcEvent('tracker:reveal', ({ projectPath, trackerProjectId, cardId }) => {
    useTrackerStore.getState().showCard(projectPath, trackerProjectId, cardId)
    useLayoutStore.getState().showMainView('tracker')
  })
}

/**
 * Доска встаёт к показанной карточке (ADR 0264): свёрнутый поток раскрывается, страница листается
 * так, чтобы карточка была посередине (вбок ряд ставит useRowScroll). Подсветка держится, пока
 * открыто окно карточки, и ещё немного после. Ответ - что показывать частям доски; карточка не с
 * этой вкладки - null.
 */
export const useBoardReveal = (
  project: TrackerProject,
  scroller: RefObject<HTMLElement | null>,
): TrackerReveal | null => {
  const reveal = useTrackerStore((state) => state.reveal)
  const isEditing = useTrackerStore((state) => state.editor !== null)
  const node = reveal && findNode([project], reveal.cardId)
  const flowId = node?.kind === 'card' ? node.flow.id : null
  const isCollapsed = useTrackerStore(
    (state) => flowId !== null && state.collapsed[flowId] === true,
  )
  const toggleFlow = useTrackerStore((state) => state.toggleFlow)
  const endReveal = useTrackerStore((state) => state.endReveal)
  const settled = useRef<TrackerReveal | null>(null)

  useLayoutEffect(() => {
    if (!reveal || !flowId || settled.current === reveal) return
    if (isCollapsed) return toggleFlow(flowId)

    settled.current = reveal
    scroller.current
      ?.querySelector(`[data-card="${CSS.escape(reveal.cardId)}"]`)
      ?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [reveal, flowId, isCollapsed, toggleFlow, scroller])

  useEffect(() => {
    if (!reveal || isEditing) return

    const timer = setTimeout(endReveal, REVEAL_LIGHT_MS)

    return () => clearTimeout(timer)
  }, [reveal, isEditing, endReveal])

  return flowId ? reveal : null
}
