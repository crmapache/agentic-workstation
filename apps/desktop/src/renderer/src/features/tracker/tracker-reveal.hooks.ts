import type { RefObject } from 'react'
import { useRef, useEffect, useLayoutEffect } from 'react'

import type { TrackerList } from '@shared/tracker'

import { useIpcEvent } from '../../lib/ipc.hooks'
import { useLayoutStore } from '../../state/layout.store'
import { isInSight } from './tracker-sight.utils'
import { REVEAL_LIGHT_MS } from './tracker.constants'
import { useTrackerStore } from './tracker.store'
import type { TrackerReveal } from './tracker.types'
import { revealedGroup } from './tracker.utils'

/**
 * Окно карточки по кнопке уведомления (ADR 0243): главный процесс уже открыл проект карточки
 * вкладкой, окну - вид трекера, вкладка листа с карточкой, её место на доске и окно
 * самой карточки. Адрес из чата (ADR 0317) ведёт той же дорогой, но без окна. Подписка одна на окно
 * (MainProcessSync).
 */
export const useTrackerRevealSync = () => {
  useIpcEvent('tracker:reveal', ({ projectPath, listId, cardId }) => {
    useTrackerStore.getState().showCard(projectPath, listId, cardId)
    useLayoutStore.getState().showMainView('tracker')
  })
  useIpcEvent('tracker:pointed', ({ projectPath, listId, id }) => {
    useTrackerStore.getState().pointOut(projectPath, listId, id)
    useLayoutStore.getState().showMainView('tracker')
  })
}

/**
 * Доска встаёт к показанной карточке (ADR 0264, 0289): полоска, в которой она лежит, раскрывается,
 * части доски раскрывают прошлую неделю или спрятанное за «Show more» сами, а страница, колонка и
 * ряд листаются так, чтобы карточка была посередине; видна целиком - доска стоит, где стояла. Искать
 * её приходится после каждой отрисовки, пока не нашлась: раскрытие идёт своими шагами. Подсветка
 * держится, пока открыто окно карточки, и ещё немного после, а у показанной без окна (номер и адрес в
 * чате, ADR 0313, 0317) - до следующего нажатия где угодно. Группу показывает та же дорога, но встаёт
 * доска к её шапке: середина длинного дня ничего не говорит. Ответ - что показывать частям доски;
 * не с этого листа - null.
 */
export const useBoardReveal = (
  list: TrackerList,
  root: RefObject<HTMLElement | null>,
): TrackerReveal | null => {
  const reveal = useTrackerStore((state) => state.reveal)
  const isEditing = useTrackerStore((state) => state.editor !== null)
  const groupId = reveal && revealedGroup(list, reveal.id)
  const isFolded = useTrackerStore((state) => groupId !== null && state.folded[groupId] === true)
  const fold = useTrackerStore((state) => state.fold)
  const endReveal = useTrackerStore((state) => state.endReveal)
  const settled = useRef<TrackerReveal | null>(null)

  useLayoutEffect(() => {
    if (!reveal || !groupId || reveal.still || settled.current === reveal) return
    if (isFolded) return fold(groupId, false)

    const isGroup = reveal.id === groupId
    const id = CSS.escape(reveal.id)
    // Тихий день и свёрнутая колонка - полоской: у неё только data-group-whole.
    const target = isGroup
      ? (root.current?.querySelector(`[data-group-column="${id}"]`) ??
        root.current?.querySelector(`[data-group-whole="${id}"]`))
      : root.current?.querySelector(`[data-card="${id}"]`)

    if (!target) return

    settled.current = reveal
    if (!isInSight(target))
      target.scrollIntoView({ block: isGroup ? 'start' : 'center', inline: 'nearest' })
  })

  useEffect(() => {
    if (!reveal || isEditing) return

    if (reveal.held) {
      // Второе нажатие двойного щелчка - то же нажатие: обводку оно не снимает.
      const release = (event: MouseEvent) => {
        if (event.detail < 2) endReveal()
      }

      document.addEventListener('mousedown', release, true)

      return () => document.removeEventListener('mousedown', release, true)
    }

    const timer = setTimeout(endReveal, REVEAL_LIGHT_MS)

    return () => clearTimeout(timer)
  }, [reveal, isEditing, endReveal])

  return groupId ? reveal : null
}
