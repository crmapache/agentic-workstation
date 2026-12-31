import { PLAYER_BAR_SELECTOR } from './PlayerBar.constants'
import type { PlayerKey } from './PlayerBar.types'

/** Время записи: «0:07», «12:40», «1:02:05». */
export const playTime = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const seconds = String(total % 60).padStart(2, '0')
  const minutes = Math.floor(total / 60) % 60
  const hours = Math.floor(total / 3600)

  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

/** Скорость на кнопке: «1×», «2.5×». */
export const rateLabel = (rate: number): string => `${rate}×`

/** Следующая скорость по кругу: кнопка на телефоне листает их нажатиями. */
export const nextRate = <Rate extends number>(options: readonly Rate[], value: Rate): Rate =>
  options[(options.indexOf(value) + 1) % options.length] ?? value

type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'target' | 'defaultPrevented' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'
>

/**
 * Что значит клавиша в проигрывателе. Открытый список скоростей держит стрелки и пробел себе. Пробел на
 * кнопке самого проигрывателя - тоже «играть»: выбрал скорость, фокус вернулся на её кнопку, и пробел
 * открывал бы список снова. Чужую кнопку (крестик) он нажимает как обычно.
 */
export const playerKey = (event: KeyPress): PlayerKey | null => {
  if (event.defaultPrevented) return null
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null

  // Документ и окно closest не знают: нажатие мимо всего.
  const target = event.target && 'closest' in event.target ? (event.target as Element) : null

  if (target?.closest('[popover]')) return null
  if (event.key === 'ArrowLeft') return 'back'
  if (event.key === 'ArrowRight') return 'forward'
  if (event.key !== ' ') return null

  const button = target?.closest('button')

  return button && !button.closest(PLAYER_BAR_SELECTOR) ? null : 'toggle'
}
