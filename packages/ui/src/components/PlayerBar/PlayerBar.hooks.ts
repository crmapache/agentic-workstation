import { useRef, useState, useEffect, useEffectEvent } from 'react'

import { SKIP_MS, REPEAT_GAP_MS, WAIT_SHOWN_MS } from './PlayerBar.constants'
import type { PlayerKeys } from './PlayerBar.types'
import { playerKey } from './PlayerBar.utils'

/**
 * Клавиши проигрывателя, как на YouTube (ADR 0316): стрелки - на десять секунд назад и вперёд, пробел -
 * играть и пауза. Слушает весь документ: после открытия фокус стоит на самом окне, после перемотки
 * мышью - на шкале, и стрелка должна делать одно и то же. Поэтому ставит их тот, у кого проигрыватель -
 * единственное, что на экране (своё окно), а не сама полоса.
 */
export const usePlayerKeys = ({ onToggle, onSkip }: PlayerKeys) => {
  const steppedAt = useRef(0)

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const key = playerKey(event)

    if (!key) return

    event.preventDefault()

    if (key === 'toggle') {
      if (!event.repeat) onToggle()

      return
    }

    const now = performance.now()

    if (event.repeat && now - steppedAt.current < REPEAT_GAP_MS) return

    steppedAt.current = now
    onSkip(key === 'back' ? -SKIP_MS : SKIP_MS)
  })

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event)

    document.addEventListener('keydown', listener)

    return () => document.removeEventListener('keydown', listener)
  }, [])
}

/** Ждём ли уже так долго, что об этом пора сказать. */
export const useLongWait = (isWaiting: boolean): boolean => {
  const [isLong, setIsLong] = useState(false)

  useEffect(() => {
    if (!isWaiting) return

    const timer = setTimeout(() => setIsLong(true), WAIT_SHOWN_MS)

    return () => {
      clearTimeout(timer)
      setIsLong(false)
    }
  }, [isWaiting])

  return isLong
}
