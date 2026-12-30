import { Play, Pause } from 'lucide-react'

import { IconButton } from '../IconButton/IconButton'
import { Slider } from '../Slider/Slider'
import { Spinner } from '../Spinner/Spinner'
import styles from './PlayerBar.module.scss'
import type { PlayerBarProps } from './PlayerBar.types'
import { playTime } from './PlayerBar.utils'

/**
 * Управление записью (ADR 0311): играть или пауза, шкала с перемоткой, время. Стоит под картинкой.
 * Звука у записи нет, поэтому громкости тоже.
 */
export const PlayerBar = ({
  isPlaying,
  isLoading = false,
  at,
  durationMs,
  playLabel,
  pauseLabel,
  seekLabel,
  size = 'md',
  onToggle,
  onSeek,
}: PlayerBarProps) => (
  <div className={styles.bar}>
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
      {isLoading && <Spinner />}
      <span>{`${playTime(at)} / ${playTime(durationMs)}`}</span>
    </span>
  </div>
)
