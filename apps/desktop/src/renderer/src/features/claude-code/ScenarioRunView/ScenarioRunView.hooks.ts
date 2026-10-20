import type { RefObject } from 'react'
import { useRef, useMemo, useEffect, useLayoutEffect } from 'react'

import { runMarks } from '../scenarios-runs.utils'
import { useScenarioLive, useScenariosView } from '../scenarios.queries'
import { useScenariosStore } from '../scenarios.store'
import type { ProjectRef } from '../scenarios.types'
import { rowAtEdge } from '../Feed/Feed.utils'
import { NEAR_PX, RUN_ROW, RUN_NOTE, RUN_AHEAD } from './ScenarioRunView.constants'
import type { RunOpening } from './ScenarioRunView.types'
import { presentScroll } from './ScenarioRunView.utils'

/** Куда встать ленте: наверх или к низу последней строки, где что-то началось. */
const targetOf = (box: HTMLElement, opening: RunOpening): number => {
  if (opening === 'top') return 0

  const begun = box.querySelectorAll(`[${RUN_ROW}]:not([${RUN_AHEAD}])`)
  const present = begun[begun.length - 1]
  const end = present
    ? present.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop
    : null

  return presentScroll(end, box.scrollHeight, box.clientHeight)
}

/** Строка у верхней кромки - ей и помнится место чтения. */
const rowAtTop = (box: HTMLElement): string | null => {
  const rows = box.querySelectorAll(`[${RUN_ROW}]`)
  const edge = box.getBoundingClientRect().top
  const row =
    rows[rowAtEdge(rows.length, (index) => rows[index]?.getBoundingClientRect().bottom ?? 0, edge)]

  return row?.getAttribute(RUN_ROW) ?? null
}

/**
 * Место ленты прогона (useRunPlace в ACC). Открытая - на том, что происходит, и следует за
 * прогоном, пока человек не прокрутил сам; вернулся к месту - снова следует. Возврат из лога
 * шага или с соседней вкладки - не открытие: лента встаёт на запомненную строку.
 */
export const useRunPlace = (runId: string, opening: RunOpening) => {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const setPlace = useScenariosStore((store) => store.setPlace)

  // Прибытие: запомненная строка есть - на неё, нет - к настоящему (это сделает эффект ниже).
  useLayoutEffect(() => {
    const box = scrollerRef.current
    const key = useScenariosStore.getState().places[runId]
    const row = box && key ? box.querySelector(`[${RUN_ROW}="${CSS.escape(key)}"]`) : null

    following.current = row === null

    if (box && row)
      box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top
  }, [runId])

  // Новая строка, пришедший вопрос, ответ на него - лента идёт следом, пока следует.
  useLayoutEffect(() => {
    const box = scrollerRef.current

    if (box && following.current) box.scrollTop = targetOf(box, opening)
  })

  // Рост без отрисовки: строка дорисовалась, приехал шрифт, поле под лентой выросло.
  useEffect(() => {
    const box = scrollerRef.current
    const content = contentRef.current

    if (!box || !content) return

    const observer = new ResizeObserver(() => {
      if (following.current) box.scrollTop = targetOf(box, opening)
    })

    observer.observe(box)
    observer.observe(content)

    return () => observer.disconnect()
  }, [opening])

  // Пишется на каждую прокрутку, а не на уходе: к уходу строк ленты уже нет на экране.
  const handleScroll = () => {
    const box = scrollerRef.current

    if (!box) return

    following.current = Math.abs(box.scrollTop - targetOf(box, opening)) <= NEAR_PX
    setPlace(runId, following.current ? null : rowAtTop(box))
  }

  return { scrollerRef, contentRef, handleScroll }
}

/**
 * Только что сказанное главному потоку - в поле зрения: слова ложатся под карточку, где стоит
 * прогон, а она бывает посреди длинной ленты, пока поле - внизу. Ответ головы ленту не двигает.
 */
export const useToldInView = (scrollerRef: RefObject<HTMLDivElement | null>, lastTold: number) => {
  const seen = useRef(lastTold)

  useEffect(() => {
    if (lastTold <= seen.current) return

    seen.current = lastTold
    scrollerRef.current
      ?.querySelector(`[${RUN_NOTE}="${lastTold}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [lastTold, scrollerRef])
}

/**
 * Метка прогона среди прогонов того же сценария (ответ или час старта); пусто, когда имени
 * хватает. Считается по всему набору: метка одного прогона в одиночку совпала бы с соседом.
 */
export const useRunMark = (project: ProjectRef, runId: string): string => {
  const runs = useScenariosView(project).data?.runs
  const live = useScenarioLive(project).data

  return useMemo(() => {
    const going = live ?? []
    const all = [...going, ...(runs ?? []).filter((run) => !going.some((one) => one.id === run.id))]

    return runMarks(all)[runId] ?? ''
  }, [live, runs, runId])
}
