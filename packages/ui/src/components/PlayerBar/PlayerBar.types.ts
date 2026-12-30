import type { IconButtonSize } from '../IconButton/IconButton.types'

export type PlayerBarProps = {
  isPlaying: boolean
  /** Отрезок ещё едет: кнопка на месте, а вместо времени - ожидание. */
  isLoading?: boolean | undefined
  /** Где сейчас и сколько всего, мс. */
  at: number
  durationMs: number
  playLabel: string
  pauseLabel: string
  /** Шкала для скринридера: «место в записи». */
  seekLabel: string
  /** touch - телефон. */
  size?: Extract<IconButtonSize, 'md' | 'touch'> | undefined
  onToggle: () => void
  onSeek: (at: number) => void
}
