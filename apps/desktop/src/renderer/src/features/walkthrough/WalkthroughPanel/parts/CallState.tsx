import { useTranslation } from 'react-i18next'

import { IconPlaque } from '@agentic-workstation/ui/IconPlaque'

import { CALL_STATE_SIGNS } from '../WalkthroughPanel.constants'
import styles from '../WalkthroughPanel.module.scss'
import type { CallStateProps } from '../WalkthroughPanel.types'

/**
 * Что делает звонок сейчас: значок тоном состояния в клетке ростом с кнопку. Подписи нет, как у
 * капсулы: словами то же пишет строка капсулы внизу, имя - для скринридера.
 */
export const CallState = ({ state }: CallStateProps) => {
  const { t } = useTranslation()
  const { icon, tone } = CALL_STATE_SIGNS[state]

  return (
    <div className={styles.slot} role="status" aria-label={t(`voice.state.${state}`)}>
      <IconPlaque icon={icon} tone={tone} />
    </div>
  )
}
