import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PictureFeed } from '@agentic-workstation/live-view/picture-feed'
import { PLAYBACK_RATES } from '@agentic-workstation/live-view/playback'
import type { PlaybackRate } from '@agentic-workstation/live-view/playback'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'
import { PlayerBar } from '@agentic-workstation/ui/PlayerBar'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'
import { samplePage } from './LiveScreenSpecimen.utils'

const SAMPLE_MS = 95_000

/**
 * Живая картинка работы ИИ (LiveScreen) со стрелкой: идёт и стоит (dimmed), а под ней управление
 * записью (PlayerBar) со скоростью - в окне и на телефоне. Перемотка двигает стрелку - так видно, что
 * она едет, а не прыгает.
 */
export const LiveScreenSpecimen = () => {
  const { t } = useTranslation('showcase')
  const [isPlaying, setIsPlaying] = useState(false)
  const [at, setAt] = useState(SAMPLE_MS / 3)
  const [rate, setRate] = useState<PlaybackRate>(1)
  const [feed] = useState(() => {
    const pictures = new PictureFeed()

    void samplePage().then((jpeg) =>
      pictures.push({ jpeg, pointer: { x: 1 / 3, y: 0.5, presses: 0 } }),
    )

    return pictures
  })

  const handleToggle = () => setIsPlaying((value) => !value)
  const handleSeek = (next: number) => {
    setAt(next)
    feed.push({ jpeg: null, pointer: { x: next / SAMPLE_MS, y: 0.5, presses: 0 } })
  }

  const bar = {
    isPlaying,
    at,
    durationMs: SAMPLE_MS,
    playLabel: t('samples.livePlay'),
    pauseLabel: t('samples.livePause'),
    seekLabel: t('samples.liveSeek'),
    speed: {
      label: t('samples.liveSpeed'),
      value: rate,
      options: PLAYBACK_RATES,
      onPick: setRate,
    },
    onToggle: handleToggle,
    onSeek: handleSeek,
  }

  return (
    <Specimen label={t('specimens.liveScreen')}>
      <div className={styles.liveSample}>
        <LiveScreen feed={feed} label={t('samples.livePicture')} />
        <PlayerBar {...bar} />
      </div>
      <div className={styles.liveSample}>
        <LiveScreen feed={feed} label={t('samples.livePicture')} dimmed />
        <PlayerBar {...bar} size="touch" />
      </div>
    </Specimen>
  )
}
