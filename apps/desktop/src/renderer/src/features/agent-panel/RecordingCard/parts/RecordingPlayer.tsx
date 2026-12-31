import { VideoOff, MonitorPlay } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PLAYBACK_RATES } from '@agentic-workstation/live-view/playback'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'
import { Modal } from '@agentic-workstation/ui/Modal'
import { PlayerBar } from '@agentic-workstation/ui/PlayerBar'
import { usePlayerKeys } from '@agentic-workstation/ui/PlayerBar.hooks'

import { usePlayback } from '../RecordingCard.hooks'
import styles from '../RecordingCard.module.scss'
import type { RecordingPlayerProps } from '../RecordingCard.types'
import { liveCaption } from '../../live-caption.utils'

/**
 * Проигрыватель записи (ADR 0311) в окне почти во всю IDE (ADR 0316): картинка, под ней управление,
 * стрелки и пробел - с клавиатуры. Подпись идёт за записью - на какой странице ИИ был в этот момент.
 * Файла больше нет - так и сказано, в обычном окне: смотреть нечего.
 */
export const RecordingPlayer = ({ recording, caption, onClose }: RecordingPlayerProps) => {
  const { t } = useTranslation()
  const player = usePlayback(recording.id)
  const { feed, state, caption: now } = player

  usePlayerKeys({ onToggle: player.toggle, onSkip: player.skip })

  return (
    <Modal
      open
      size={state.isFailed ? 'md' : 'full'}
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
            size="fill"
          />
          <PlayerBar
            isPlaying={state.isPlaying}
            isLoading={state.isLoading}
            at={state.at}
            durationMs={recording.durationMs}
            playLabel={t('agentPanel.recording.play')}
            pauseLabel={t('agentPanel.recording.pause')}
            seekLabel={t('agentPanel.recording.seek')}
            speed={{
              label: t('agentPanel.recording.speed'),
              value: player.rate,
              options: PLAYBACK_RATES,
              onPick: player.setRate,
            }}
            onToggle={player.toggle}
            onSeek={player.seek}
          />
        </div>
      )}
    </Modal>
  )
}
