import { useTranslation } from 'react-i18next'

import { MIC_ICON, HANG_UP_ICON, MIC_OFF_ICON } from '../WalkthroughPanel.constants'
import type { CallControlsProps } from '../WalkthroughPanel.types'
import { CallState } from './CallState'
import { ToolButton } from './ToolButton'

/** Звонок на пульте: что он делает, микрофон и трубка - их видно и вне IDE (ADR 0140). */
export const CallControls = ({ call, onMute, onHangUp }: CallControlsProps) => {
  const { t } = useTranslation()

  const handleMute = () => onMute(!call.muted)

  return (
    <>
      <CallState state={call.state} />
      <ToolButton
        icon={call.muted ? MIC_OFF_ICON : MIC_ICON}
        label={call.muted ? t('walkthrough.panel.unmute') : t('walkthrough.panel.mute')}
        active={call.muted}
        onPress={handleMute}
      />
      <ToolButton
        icon={HANG_UP_ICON}
        label={t('walkthrough.panel.hangUp')}
        danger
        onPress={onHangUp}
      />
    </>
  )
}
