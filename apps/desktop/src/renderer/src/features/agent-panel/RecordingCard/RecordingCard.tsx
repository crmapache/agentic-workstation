import { memo, useState } from 'react'
import { Play, Trash2, VideoOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'
import { playTime } from '@agentic-workstation/ui/PlayerBar.utils'

import { liveCaption } from '../live-caption.utils'
import { deleteRecording } from '../../../state/recordings.queries'
import { PLAY_ICON_SIZE } from './RecordingCard.constants'
import { useRecordingCover } from './RecordingCard.hooks'
import styles from './RecordingCard.module.scss'
import type { RecordingCardProps } from './RecordingCard.types'
import { RecordingPlayer } from './parts/RecordingPlayer'

/**
 * Запись того, что ИИ делал в браузере и на экране за этот ход (ADR 0311): обложка, где он был и
 * сколько длится. Нажатие открывает проигрыватель. Файла больше нет (вышел срок, кончилось место) -
 * карточка остаётся и говорит об этом: иначе непонятно, куда запись делась.
 */
export const RecordingCard = memo(({ recording }: RecordingCardProps) => {
  const { t } = useTranslation()
  const [isPlaying, setIsPlaying] = useState(false)
  const [isAsking, setIsAsking] = useState(false)
  const cover = useRecordingCover(recording)
  const caption = liveCaption(t, recording)

  const handleOpen = () => setIsPlaying(true)
  const handleClose = () => setIsPlaying(false)
  const handleKeep = () => setIsAsking(false)
  const handleDelete = () => {
    setIsAsking(false)
    void deleteRecording(recording.id)
  }
  // Удалять уже нечего - карточка просто уходит.
  const handleTrash = () => (recording.isAvailable ? setIsAsking(true) : handleDelete())

  return (
    <>
      <Card size="sm" onPress={recording.isAvailable ? handleOpen : undefined}>
        <div className={styles.row}>
          {recording.isAvailable ? (
            <button
              type="button"
              className={styles.cover}
              aria-label={t('agentPanel.recording.playNamed', { what: caption })}
              onClick={handleOpen}>
              <LiveScreen feed={cover} label="" size="thumb" />
              <span className={styles.play}>
                <Play size={PLAY_ICON_SIZE} aria-hidden />
              </span>
            </button>
          ) : (
            <span className={styles.gone}>
              <VideoOff size={PLAY_ICON_SIZE} aria-hidden />
            </span>
          )}
          <div className={styles.text}>
            <span className={styles.title}>
              {t(
                recording.isAvailable ? 'agentPanel.recording.title' : 'agentPanel.recording.gone',
              )}
            </span>
            <span className={styles.caption}>{caption}</span>
            {recording.isAvailable && (
              <span className={styles.time}>{playTime(recording.durationMs)}</span>
            )}
          </div>
          <IconButton
            icon={Trash2}
            size="sm"
            label={t(
              recording.isAvailable ? 'agentPanel.recording.delete' : 'agentPanel.recording.hide',
            )}
            onClick={handleTrash}
          />
        </div>
      </Card>
      {/* Окна - рядом с карточкой: нажатие в них карточка приняла бы за своё. */}
      {isPlaying && (
        <RecordingPlayer recording={recording} caption={caption} onClose={handleClose} />
      )}
      <ConfirmDialog
        open={isAsking}
        title={t('agentPanel.recording.deleteTitle')}
        subject={caption}
        note={t('agentPanel.recording.deleteNote')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('agentPanel.recording.delete')}
        onConfirm={handleDelete}
        onClose={handleKeep}
      />
    </>
  )
})

RecordingCard.displayName = 'RecordingCard'
