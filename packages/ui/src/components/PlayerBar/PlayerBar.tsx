import { Play, Pause } from 'lucide-react'

import { IconButton } from '../IconButton/IconButton'
import { Slider } from '../Slider/Slider'
import { Spinner } from '../Spinner/Spinner'
import { useLongWait } from './PlayerBar.hooks'
import styles from './PlayerBar.module.scss'
import type { PlayerBarProps } from './PlayerBar.types'
import { playTime } from './PlayerBar.utils'
import { SpeedButton } from './parts/SpeedButton'
import { SpeedCycle } from './parts/SpeedCycle'

/**
 * Управление записью (ADR 0311, 0316): играть или пауза, шкала с перемоткой, время и скорость. Стоит под
 * картинкой. Звука у записи нет, поэтому громкости тоже. Стрелки и пробел - usePlayerKeys у окна,
 * где проигрыватель один.
 */
export const PlayerBar = <Rate extends number>({
  isPlaying,
  isLoading = false,
  at,
  durationMs,
  playLabel,
  pauseLabel,
  seekLabel,
  speed,
  size = 'md',
  onToggle,
  onSeek,
}: PlayerBarProps<Rate>) => {
  const isLongWait = useLongWait(isLoading)

  return (
    <div className={styles.bar} data-player-bar>
      <IconButton
        icon={isPlaying ? Pause : Play}
        size={size}
        label={isPlaying ? pauseLabel : playLabel}
        onClick={onToggle}
      />
      <div className={styles.track}>
        <Slider
          label={seekLabel}
          hideLabel
          value={Math.min(at, durationMs)}
          min={0}
          max={Math.max(1, durationMs)}
          step={100}
          onChange={onSeek}
        />
      </div>
      <span className={styles.time}>
        {isLongWait && <Spinner />}
        <span>{`${playTime(at)} / ${playTime(durationMs)}`}</span>
      </span>
      {speed && (size === 'touch' ? <SpeedCycle {...speed} /> : <SpeedButton {...speed} />)}
    </div>
  )
}
