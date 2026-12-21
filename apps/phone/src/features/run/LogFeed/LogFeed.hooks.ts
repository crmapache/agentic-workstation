import { useRef, useMemo, useLayoutEffect } from 'react'

import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query'

import type { StepLogWire } from '@agentic-workstation/remote-protocol/scenario-wire-types'

import { logView } from './LogFeed.utils'

/** Журнал страницами у IDE: шаг сценария (scenarios.log) или прогон задания (tasks.log). */
export type LogPages = UseInfiniteQueryResult<InfiniteData<StepLogWire>>

/**
 * Журнал лентой и место прокрутки. Первая страница встаёт низом к низу экрана (конец разговора);
 * страница выше - над лентой, а то, что человек читал, остаётся на месте: место держит расстояние
 * до низа, как в разговоре. Свежее (reset) - снова с конца: склеивать новые страницы со старыми по
 * месту ненадёжно.
 */
export const useLogFeed = (log: LogPages, logKey: string) => {
  const bodyRef = useRef<HTMLDivElement>(null)
  const placed = useRef(false)
  const held = useRef<{ fromBottom: number; firstId: string } | null>(null)
  const pages = log.data?.pages
  const view = useMemo(() => (pages ? logView(logKey, pages) : undefined), [pages, logKey])

  useLayoutEffect(() => {
    const body = bodyRef.current

    if (!body || !view) return

    const place = held.current

    if (place && view.items[0]?.id !== place.firstId) {
      body.scrollTop = body.scrollHeight - place.fromBottom
      held.current = null
    } else if (!placed.current && view.items.length > 0) {
      body.scrollTop = body.scrollHeight
      placed.current = true
    }
  }, [view])

  const handleLoadEarlier = () => {
    const body = bodyRef.current

    if (log.isFetchingPreviousPage) return
    if (body) {
      held.current = {
        fromBottom: body.scrollHeight - body.scrollTop,
        firstId: view?.items[0]?.id ?? '',
      }
    }

    void log.fetchPreviousPage()
  }

  const resetPlace = () => {
    placed.current = false
    held.current = null
  }

  return {
    bodyRef,
    view,
    found: pages?.at(-1)?.found ?? true,
    handleLoadEarlier,
    resetPlace,
  }
}

export type LogFeedState = ReturnType<typeof useLogFeed>
