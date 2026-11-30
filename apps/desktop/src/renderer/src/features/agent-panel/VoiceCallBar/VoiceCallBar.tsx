import { Mic, Play, Pause, MicOff, PhoneOff, Highlighter } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { VoiceCallView } from '@shared/voice'

import { Badge } from '@agentic-workstation/ui/Badge'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useVoiceCallActions } from '../../../state/voice.queries'
import { callStateText } from '../../../state/voice.utils'
import styles from './VoiceCallBar.module.scss'

/**
 * Полоса голосового звонка над полем его разговора (ADR 0104, 0140): что звонок делает (и идёт ли
 * показ на экране), живой текст реплики, пока человек говорит, и кнопки. У звонка с компьютера -
 * микрофон и пауза (ADR 0150: звонок не слышит, молчит и ничего не делает на экране, пока её не
 * снимут), а со звонком с экраном - маркер (ADR 0153): показать ИИ место и в самой IDE, где пульта
 * нет; взятый маркер ставит пульт, там его откладывают. У всех - положить трубку. Звонок с
 * телефона виден и здесь, пауза у него своя.
 */
export const VoiceCallBar = ({ call }: { call: VoiceCallView }) => {
  const { t } = useTranslation()
  const actions = useVoiceCallActions(call.id)
  const isPaused = call.state === 'paused'

  const handleMute = () => void actions.mute(!call.muted)
  const handlePause = () => void actions.pause(!isPaused)
  const handleEnd = () => void actions.end()
  const handleMark = () => actions.mark()

  return (
    <div className={styles.callBar}>
      <Badge tone={call.state === 'reconnecting' ? 'warning' : 'accent'}>
        {call.screen === 'showing'
          ? t('walkthrough.barState', { state: callStateText(t, call) })
          : callStateText(t, call)}
      </Badge>
      <span className={styles.heard}>{call.heard}</span>
      {call.origin === 'desktop' && (
        <>
          {call.screen && (
            <IconButton
              icon={Highlighter}
              label={t('walkthrough.panel.markerHint')}
              size="sm"
              onClick={handleMark}
            />
          )}
          <IconButton
            icon={call.muted ? MicOff : Mic}
            label={call.muted ? t('voice.unmute') : t('voice.mute')}
            size="sm"
            active={call.muted}
            onClick={handleMute}
          />
          <IconButton
            icon={isPaused ? Play : Pause}
            label={isPaused ? t('voice.resume') : t('voice.pause')}
            size="sm"
            active={isPaused}
            onClick={handlePause}
          />
        </>
      )}
      <IconButton
        icon={PhoneOff}
        label={t('voice.end')}
        size="sm"
        variant="danger"
        onClick={handleEnd}
      />
    </div>
  )
}
