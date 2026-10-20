import { useRef, useEffect, useLayoutEffect } from 'react'

import type { FeedItem } from '@shared/claude-feed'

import { LOG_BOTTOM_PX } from './ScenarioStepLog.constants'

const isAtBottom = (box: HTMLElement) =>
  box.scrollHeight - box.scrollTop - box.clientHeight <= LOG_BOTTOM_PX

/**
 * Прокрутка лога шага - как разговор из истории: открывается концом и держится у конца, пока
 * строки дорисовываются (подсветка кода, картинки); страница выше («load earlier») встаёт над
 * читаемым, не сдвигая его.
 */
export const useLogScroll = (items: readonly FeedItem[]) => {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const held = useRef<{ height: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const box = scrollerRef.current
    const before = held.current

    if (!box) return

    if (before) {
      box.scrollTop = before.top + (box.scrollHeight - before.height)
      held.current = null
    } else if (stick.current) {
      box.scrollTop = box.scrollHeight
    }
  }, [items])

  useEffect(() => {
    const box = scrollerRef.current
    const content = contentRef.current

    if (!box || !content) return

    const observer = new ResizeObserver(() => {
      if (stick.current && !held.current) box.scrollTop = box.scrollHeight
    })

    observer.observe(box)
    observer.observe(content)

    return () => observer.disconnect()
  }, [])

  const handleScroll = () => {
    const box = scrollerRef.current

    if (box) stick.current = isAtBottom(box)
  }

  /** Перед просьбой о странице выше: запомнить, что читают, - она встанет над этим. */
  const holdPlace = () => {
    const box = scrollerRef.current

    if (box) held.current = { height: box.scrollHeight, top: box.scrollTop }
  }

  return { scrollerRef, contentRef, handleScroll, holdPlace }
}
