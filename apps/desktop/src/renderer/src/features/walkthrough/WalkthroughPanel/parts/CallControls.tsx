import { useTranslation } from 'react-i18next'

import { HANG_UP_ICON } from '../WalkthroughPanel.constants'
import type { CallControlsProps } from '../WalkthroughPanel.types'
import { CallState } from './CallState'
import { ToolButton } from './ToolButton'

/**
 * Звонок на пульте: что он делает и трубка - их видно и вне IDE (ADR 0140). Пауза и микрофон -
 * в капсуле внизу экрана (ADR 0150).
 */
export const CallControls = ({ call, onHangUp }: CallControlsProps) => {
  const { t } = useTranslation()

  return (
    <>
      <CallState state={call.state} />
      <ToolButton
        icon={HANG_UP_ICON}
        label={t('walkthrough.panel.hangUp')}
        danger
        onPress={onHangUp}
      />
    </>
  )
}
