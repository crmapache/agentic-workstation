import type { MouseEvent as ReactMouseEvent } from 'react'
import { useRef, useState, useEffect, useCallback } from 'react'

import { artifactChip } from '@shared/artifact-link'
import type { ArtifactCard } from '@shared/artifacts'

import { swallowEndingClick } from '../../../lib/drag-gesture'
import { DRAG_THRESHOLD_PX } from '../../../lib/drag-gesture.constants'
import { chatDropAt, dropIntoChat, useChatDropStore } from '../../../state/chat-drop.store'

/** Что несут и где рука. */
export type TileGrab = { card: ArtifactCard; x: number; y: number }

export type TilePress = (event: ReactMouseEvent<HTMLElement>, card: ArtifactCard) => void

/**
 * Плитку несут в поле чата, как карточку трекера (ADR 0127): под рукой ярлык страницы, поле под ней
 * светится, бросок кладёт чип. Больше нести её некуда - полка стоит по дням. Esc - отмена.
 */
export const useTileDrag = () => {
  const [grab, setGrab] = useState<TileGrab | null>(null)
  const cancel = useRef<(() => void) | null>(null)

  useEffect(() => () => cancel.current?.(), [])

  const press: TilePress = useCallback((event, card) => {
    if (event.button !== 0) return

    const start = { x: event.clientX, y: event.clientY }
    let isCarried = false
    let zone: string | null = null

    const finish = (isDropped: boolean) => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
      window.removeEventListener('keydown', handleKey, true)
      cancel.current = null

      if (!isCarried) return

      swallowEndingClick()
      useChatDropStore.getState().setOver(null)
      setGrab(null)

      if (isDropped && zone) dropIntoChat(zone, artifactChip(card))
    }
    const handleMove = (move: MouseEvent) => {
      const distance = Math.hypot(move.clientX - start.x, move.clientY - start.y)

      if (!isCarried && distance < DRAG_THRESHOLD_PX) return

      isCarried = true
      zone = chatDropAt(move.clientX, move.clientY)
      useChatDropStore.getState().setOver(zone)
      setGrab({ card, x: move.clientX, y: move.clientY })
    }
    const handleUp = () => finish(true)
    const handleKey = (key: KeyboardEvent) => {
      if (key.key !== 'Escape' || !isCarried) return

      key.preventDefault()
      key.stopPropagation()
      finish(false)
    }

    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    window.addEventListener('keydown', handleKey, true)
    cancel.current = () => finish(false)
  }, [])

  return { grab, press }
}
