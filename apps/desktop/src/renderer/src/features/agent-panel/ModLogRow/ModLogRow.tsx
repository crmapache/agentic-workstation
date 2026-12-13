import { useTranslation } from 'react-i18next'

import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import styles from './ModLogRow.module.scss'
import type { ModLogRowProps } from './ModLogRow.types'

/**
 * Строка лога мода CLI в ленте (`ui_log`, как в ACC): имя мода и его слова, как он их
 * написал. Своего у панели здесь только подпись Mod.
 */
export const ModLogRow = ({ item }: ModLogRowProps) => {
  const { t } = useTranslation()

  return (
    <NoteLine label={t('agentPanel.mods.logLabel')}>
      <span className={styles.name}>{item.subject}</span> {item.detail}
    </NoteLine>
  )
}
