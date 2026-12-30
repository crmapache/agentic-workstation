import { VideoOff, MonitorPlay } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'
import { Modal } from '@agentic-workstation/ui/Modal'
import { PlayerBar } from '@agentic-workstation/ui/PlayerBar'

import { usePlayback } from '../RecordingCard.hooks'
import styles from '../RecordingCard.module.scss'
import type { RecordingPlayerProps } from '../RecordingCard.types'
import { liveCaption } from '../../live-caption.utils'

/**
 * Проигрыватель записи (ADR 0311) в своём окне: картинка, под ней управление. Подпись идёт за записью -
 * на какой странице ИИ был в этот момент. Файла больше нет - так и сказано.
 */
export const RecordingPlayer = ({ recording, caption, onClose }: RecordingPlayerProps) => {
  const { t } = useTranslation()
  const { feed, state, caption: now, toggle, seek } = usePlayback(recording.id)

  return (
    <Modal
      open
      size="lg"
      icon={MonitorPlay}
      title={t('agentPanel.recording.title')}
      description={now ? liveCaption(t, now) : caption}
      closeLabel={t('common.close')}
      onClose={onClose}>
      {state.isFailed ? (
        <EmptyState
          icon={VideoOff}
          title={t('agentPanel.recording.gone')}
          description={t('agentPanel.recording.goneText')}
        />
      ) : (
        <div className={styles.player}>
          <LiveScreen
            feed={feed}
            label={t('agentPanel.live.picture', { what: caption })}
            size="stage"
          />
          <PlayerBar
            isPlaying={state.isPlaying}
            isLoading={state.isLoading}
            at={state.at}
            durationMs={recording.durationMs}
            playLabel={t('agentPanel.recording.play')}
            pauseLabel={t('agentPanel.recording.pause')}
            seekLabel={t('agentPanel.recording.seek')}
            onToggle={toggle}
            onSeek={seek}
          />
        </div>
      )}
    </Modal>
  )
}
