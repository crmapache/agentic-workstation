import { useState } from 'react'
import { VideoOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PLAYBACK_RATES } from '@agentic-workstation/live-view/playback'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'
import { Modal } from '@agentic-workstation/ui/Modal'
import { PlayerBar } from '@agentic-workstation/ui/PlayerBar'

import { usePlayback } from '../RecordingCard.hooks'
import styles from '../RecordingCard.module.scss'
import type { RecordingPlayerProps } from '../RecordingCard.types'
import { liveCaption } from '../../../../lib/live-caption.utils'
import { LiveStage } from '../../../../shell/LiveStage/LiveStage'

/**
 * Проигрыватель записи (ADR 0311): файл остаётся у компьютера, телефон читает его кусками, пока
 * смотрит. Нажатие на картинку - на весь экран, запись идёт дальше. Файла больше нет или компьютер
 * не ответил - так и сказано.
 */
export const RecordingPlayer = ({ agentId, recording, caption, onClose }: RecordingPlayerProps) => {
  const { t } = useTranslation()
  const [isFull, setIsFull] = useState(false)
  const player = usePlayback(agentId, recording.id)
  const { feed, state, caption: now } = player
  const label = t('live.picture', { what: caption })

  return (
    <Modal
      open
      title={t('recording.title')}
      description={now ? liveCaption(t, now) : caption}
      closeLabel={t('common.close')}
      closeSize="touch"
      onClose={onClose}>
      {state.isFailed ? (
        <EmptyState
          icon={VideoOff}
          title={t('recording.gone')}
          description={t('recording.goneText')}
        />
      ) : (
        <div className={styles.player}>
          <button
            type="button"
            className={styles.picture}
            aria-label={t('live.expand')}
            onClick={() => setIsFull(true)}>
            <LiveScreen feed={feed} label={label} size="stage" />
          </button>
          <PlayerBar
            size="touch"
            isPlaying={state.isPlaying}
            isLoading={state.isLoading}
            at={state.at}
            durationMs={recording.durationMs}
            playLabel={t('recording.play')}
            pauseLabel={t('recording.pause')}
            seekLabel={t('recording.seek')}
            speed={{
              label: t('recording.speed'),
              value: player.rate,
              options: PLAYBACK_RATES,
              onPick: player.setRate,
            }}
            onToggle={player.toggle}
            onSeek={player.seek}
          />
          <LiveStage feed={feed} label={label} open={isFull} onClose={() => setIsFull(false)} />
        </div>
      )}
    </Modal>
  )
}
