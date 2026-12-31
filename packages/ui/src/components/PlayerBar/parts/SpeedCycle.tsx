import type { PlayerSpeed } from '../PlayerBar.types'
import { nextRate, rateLabel } from '../PlayerBar.utils'
import { Button } from '../../Button/Button'

/** Скорость на телефоне: нажатие - следующая по кругу, как у голосовых в мессенджерах. */
export const SpeedCycle = <Rate extends number>({
  label,
  value,
  options,
  onPick,
}: PlayerSpeed<Rate>) => (
  <Button
    variant="ghost"
    size="touch"
    aria-label={`${label}: ${rateLabel(value)}`}
    onClick={() => onPick(nextRate(options, value))}>
    {rateLabel(value)}
  </Button>
)
