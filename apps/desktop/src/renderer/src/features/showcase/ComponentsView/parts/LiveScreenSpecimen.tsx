import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PictureFeed } from '@agentic-workstation/live-view/picture-feed'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'
import { PlayerBar } from '@agentic-workstation/ui/PlayerBar'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'
import { samplePage } from './LiveScreenSpecimen.utils'

const SAMPLE_MS = 95_000

/**
 * Живая картинка работы ИИ (LiveScreen) со стрелкой: идёт и стоит (dimmed), а под ней управление
 * записью (PlayerBar). Перемотка двигает стрелку - так видно, что она едет, а не прыгает.
 */
export const LiveScreenSpecimen = () => {
  const { t } = useTranslation('showcase')
  const [isPlaying, setIsPlaying] = useState(false)
  const [at, setAt] = useState(SAMPLE_MS / 3)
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

  return (
    <Specimen label={t('specimens.liveScreen')}>
      <div className={styles.liveSample}>
        <LiveScreen feed={feed} label={t('samples.livePicture')} />
        <PlayerBar
          isPlaying={isPlaying}
          at={at}
          durationMs={SAMPLE_MS}
          playLabel={t('samples.livePlay')}
          pauseLabel={t('samples.livePause')}
          seekLabel={t('samples.liveSeek')}
          onToggle={handleToggle}
          onSeek={handleSeek}
        />
      </div>
      <div className={styles.liveSample}>
        <LiveScreen feed={feed} label={t('samples.livePicture')} dimmed />
      </div>
    </Specimen>
  )
}
