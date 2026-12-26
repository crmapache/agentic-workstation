import type { RefObject } from 'react'
import { useRef, useEffect, useLayoutEffect } from 'react'

import type { TrackerList } from '@shared/tracker'

import { useIpcEvent } from '../../lib/ipc.hooks'
import { useLayoutStore } from '../../state/layout.store'
import { REVEAL_LIGHT_MS } from './tracker.constants'
import { useTrackerStore } from './tracker.store'
import type { TrackerReveal } from './tracker.types'
import { findNode } from './tracker.utils'

/**
 * Окно карточки по кнопке уведомления (ADR 0243): главный процесс уже открыл проект карточки
 * вкладкой, окну - вид трекера, вкладка листа с карточкой, её место на доске и окно
 * самой карточки. Подписка одна на окно (MainProcessSync).
 */
export const useTrackerRevealSync = () => {
  useIpcEvent('tracker:reveal', ({ projectPath, listId, cardId }) => {
    useTrackerStore.getState().showCard(projectPath, listId, cardId)
    useLayoutStore.getState().showMainView('tracker')
  })
}

/**
 * Доска встаёт к показанной карточке (ADR 0264, 0289): полоска, в которой она лежит, раскрывается,
 * части доски раскрывают прошлую неделю или спрятанное за «Show more» сами, а страница, колонка и
 * ряд листаются так, чтобы карточка была посередине. Искать её приходится после каждой отрисовки,
 * пока не нашлась: раскрытие идёт своими шагами. Подсветка держится, пока открыто окно карточки, и
 * ещё немного после. Ответ - что показывать частям доски; карточка не с этого листа - null.
 */
export const useBoardReveal = (
  list: TrackerList,
  root: RefObject<HTMLElement | null>,
): TrackerReveal | null => {
  const reveal = useTrackerStore((state) => state.reveal)
  const isEditing = useTrackerStore((state) => state.editor !== null)
  const node = reveal && findNode([list], reveal.cardId)
  const groupId = node?.kind === 'card' ? node.group.id : null
  const isFolded = useTrackerStore((state) => groupId !== null && state.folded[groupId] === true)
  const fold = useTrackerStore((state) => state.fold)
  const endReveal = useTrackerStore((state) => state.endReveal)
  const settled = useRef<TrackerReveal | null>(null)

  useLayoutEffect(() => {
    if (!reveal || !groupId || reveal.still || settled.current === reveal) return
    if (isFolded) return fold(groupId, false)

    const card = root.current?.querySelector(`[data-card="${CSS.escape(reveal.cardId)}"]`)

    if (!card) return

    settled.current = reveal
    card.scrollIntoView({ block: 'center', inline: 'nearest' })
  })

  useEffect(() => {
    if (!reveal || isEditing) return

    const timer = setTimeout(endReveal, REVEAL_LIGHT_MS)

    return () => clearTimeout(timer)
  }, [reveal, isEditing, endReveal])

  return groupId ? reveal : null
}
