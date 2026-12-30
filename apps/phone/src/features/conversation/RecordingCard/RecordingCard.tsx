import { memo, useState } from 'react'
import { Play, VideoOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'
import { playTime } from '@agentic-workstation/ui/PlayerBar.utils'

import { liveCaption } from '../../../lib/live-caption.utils'
import { PLAY_ICON_SIZE } from './RecordingCard.constants'
import { useRecordingCover } from './RecordingCard.hooks'
import styles from './RecordingCard.module.scss'
import type { RecordingCardProps } from './RecordingCard.types'
import { RecordingPlayer } from './parts/RecordingPlayer'

/**
 * Запись того, что ИИ делал в браузере и на экране за ход (ADR 0311): обложка, где он был и сколько
 * длится. Нажатие открывает проигрыватель. Файла у компьютера больше нет - карточка так и говорит.
 * Удалить запись - за столом.
 */
export const RecordingCard = memo(({ agentId, recording }: RecordingCardProps) => {
  const { t } = useTranslation()
  const [isPlaying, setIsPlaying] = useState(false)
  const cover = useRecordingCover(agentId, recording)
  const caption = liveCaption(t, recording)
  const { isAvailable } = recording
  const words = (
    <span className={styles.text}>
      <span className={styles.title}>{t(isAvailable ? 'recording.title' : 'recording.gone')}</span>
      <span className={styles.caption}>{caption}</span>
      {isAvailable && <span className={styles.time}>{playTime(recording.durationMs)}</span>}
    </span>
  )

  return (
    <>
      <Card size="sm">
        {isAvailable ? (
          <button type="button" className={styles.row} onClick={() => setIsPlaying(true)}>
            <span className={styles.cover}>
              <LiveScreen feed={cover} label="" size="thumb" />
              <span className={styles.play}>
                <Play size={PLAY_ICON_SIZE} aria-hidden />
              </span>
            </span>
            {words}
          </button>
        ) : (
          <div className={styles.row}>
            <span className={styles.gone}>
              <VideoOff size={PLAY_ICON_SIZE} aria-hidden />
            </span>
            {words}
          </div>
        )}
      </Card>
      {isPlaying && (
        <RecordingPlayer
          agentId={agentId}
          recording={recording}
          caption={caption}
          onClose={() => setIsPlaying(false)}
        />
      )}
    </>
  )
})

RecordingCard.displayName = 'RecordingCard'
