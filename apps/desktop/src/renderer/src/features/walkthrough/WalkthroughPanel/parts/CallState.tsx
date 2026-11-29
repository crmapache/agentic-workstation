import { useTranslation } from 'react-i18next'

import { IconPlaque } from '@agentic-workstation/ui/IconPlaque'

import { CALL_STATE_SIGNS } from '../WalkthroughPanel.constants'
import styles from '../WalkthroughPanel.module.scss'
import type { CallStateProps } from '../WalkthroughPanel.types'

/** Что делает звонок сейчас: значок тоном состояния и подпись под ним, как у кнопок пульта. */
export const CallState = ({ state }: CallStateProps) => {
  const { t } = useTranslation()
  const { icon, tone } = CALL_STATE_SIGNS[state]

  return (
    <div className={styles.tool} role="status">
      <IconPlaque icon={icon} tone={tone} />
      <span className={styles.caption}>{t(`voice.state.${state}`)}</span>
    </div>
  )
}
