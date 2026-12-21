import type { RefObject } from 'react'
import { useMemo, useEffect, useEffectEvent } from 'react'

import type { TrackerBoard } from '@shared/tracker'
import { searchWords } from '@shared/tracker-search'
import type { Project } from '@shared/workspace'

import { isFindKey, withMacKeys } from '../../../lib/keys'
import { useTrackerSearch } from '../../../state/tracker.queries'
import type { CardSearch } from './TrackerSearch.types'
import { foundOf } from './TrackerSearch.utils'

/** Найденное по запросу; null - искать нечего или первый ответ ещё едет. */
export const useCardSearch = (
  project: Project,
  board: TrackerBoard,
  query: string,
): CardSearch | null => {
  const typed = query.trim()
  const hasWords = searchWords(typed).length > 0
  const { data } = useTrackerSearch(project, hasWords ? typed : '')

  return useMemo(
    () =>
      hasWords && data
        ? {
            query: data.query,
            words: searchWords(data.query),
            found: foundOf(board, data.hits),
            total: data.total,
            isStale: data.query !== typed,
          }
        : null,
    [hasWords, data, board, typed],
  )
}

/**
 * ⌘F ведёт в поле поиска, пока доска на экране (вид, однажды открытый, остаётся смонтированным и
 * прячется). Нажатие, которое уже забрали (лента чата, редактор), и нажатие в чужом поле ввода - не
 * наше: там человек ищет или печатает своё. Поверх модального окна доска мёртвая.
 */
export const useFindKey = (input: RefObject<HTMLInputElement | null>, onFind: () => void) => {
  const handleFind = useEffectEvent(onFind)

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isFindKey(withMacKeys(event))) return
      if (!input.current?.checkVisibility() || document.querySelector('dialog:modal')) return

      const field =
        event.target instanceof Element &&
        event.target.closest('input, textarea, [contenteditable="true"]')

      if (field && field !== input.current) return

      event.preventDefault()
      handleFind()
    }

    window.addEventListener('keydown', handleKey)

    return () => window.removeEventListener('keydown', handleKey)
  }, [input])
}
