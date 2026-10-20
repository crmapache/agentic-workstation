import { useState, useEffect } from 'react'

import { drawPoster } from '../stats-poster.utils'
import {
  POSTER_MARK,
  POSTER_SCREEN,
  POSTER_HEADING,
  SAVED_SHOWN_MS,
  POSTER_BACKGROUND,
  POSTER_CARD_WIDTH,
} from '../stats.constants'
import { invoke } from '../../../lib/ipc'
import type { ShareState, StatsShareButtonProps } from './StatsShareButton.types'

/**
 * Сохранить картинку: нарисовать в окне, отдать байты главному процессу (он пишет в
 * Загрузки). Рисование - заметная пауза, поэтому кнопка говорит, что делает, потом - что
 * готово; нажатие на «готово» показывает файл в Finder.
 */
export const useShare = ({ target, name, card = false }: StatsShareButtonProps) => {
  const [state, setState] = useState<ShareState>('idle')

  useEffect(() => {
    if (state !== 'done' && state !== 'failed') return

    const timer = setTimeout(() => setState('idle'), SAVED_SHOWN_MS)

    return () => clearTimeout(timer)
  }, [state])

  const share = async () => {
    const node = target.current

    if (state === 'done') return void invoke('claudeStats:revealImage')
    if (!node || state === 'drawing') return

    setState('drawing')

    try {
      const background = getComputedStyle(document.documentElement)
        .getPropertyValue(POSTER_BACKGROUND)
        .trim()
      // Образцы шапки и подписи лежат на экране статистики, спрятанные.
      const screen = node.closest(`[${POSTER_SCREEN}]`) ?? node
      const data = await drawPoster(node, {
        width: card ? POSTER_CARD_WIDTH : undefined,
        before: card ? screen.querySelector<HTMLElement>(`[${POSTER_HEADING}]`) : null,
        after: screen.querySelector<HTMLElement>(`[${POSTER_MARK}]`),
        background,
      })
      const outcome = await invoke('claudeStats:saveImage', { name, data })

      setState(outcome.ok ? 'done' : 'failed')
    } catch (error) {
      console.warn('[claude-code] картинка статистики не нарисовалась:', error)
      setState('failed')
    }
  }

  return { state, share }
}
