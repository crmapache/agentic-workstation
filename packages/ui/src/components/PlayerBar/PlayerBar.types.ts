import type { IconButtonSize } from '../IconButton/IconButton.types'

/** Скорость записи: какая сейчас и из каких выбирают. */
export type PlayerSpeed<Rate extends number> = {
  /** Подпись кнопки и списка для скринридера: «Speed». */
  label: string
  value: Rate
  options: readonly Rate[]
  onPick: (rate: Rate) => void
}

/** Что делают клавиши проигрывателя: пробел и стрелки. */
export type PlayerKeys = {
  onToggle: () => void
  /** Шаг по записи, мс: назад - меньше нуля. */
  onSkip: (by: number) => void
}

export type PlayerKey = 'toggle' | 'back' | 'forward'

export type PlayerBarProps<Rate extends number = number> = {
  isPlaying: boolean
  /** Отрезок ещё едет. Знак ожидания у времени встаёт, только если это затянулось. */
  isLoading?: boolean | undefined
  /** Где сейчас и сколько всего, мс. */
  at: number
  durationMs: number
  playLabel: string
  pauseLabel: string
  /** Шкала для скринридера: «место в записи». */
  seekLabel: string
  /** Скорость справа: в окне - список, на телефоне (touch) кнопка листает её нажатиями по кругу. */
  speed?: PlayerSpeed<Rate> | undefined
  /** touch - телефон. */
  size?: Extract<IconButtonSize, 'md' | 'touch'> | undefined
  onToggle: () => void
  onSeek: (at: number) => void
}
