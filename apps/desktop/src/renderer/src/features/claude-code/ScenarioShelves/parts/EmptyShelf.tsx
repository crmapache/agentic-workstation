import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'

import { SHELF_WORDS } from '../ScenarioShelves.constants'
import styles from '../ScenarioShelves.module.scss'
import type { EmptyShelfProps } from '../ScenarioShelves.types'

/**
 * Пустая полка ростом со строку: что на неё кладут, и «New scenario» сразу на эту полку.
 * Полка, которая опустела (удалили последний, перенесли на соседнюю), не двигает то, что под ней.
 */
export const EmptyShelf = ({ scope, onCreate }: EmptyShelfProps) => {
  const { t } = useTranslation()
  const words = SHELF_WORDS[scope]

  return (
    <div className={styles.empty}>
      <span className={styles.emptyText}>
        <span className={styles.emptyTitle}>{t(words.empty)}</span>
        <span className={styles.emptyNote}>{t(words.emptyNote)}</span>
      </span>
      <Button size="sm" onClick={() => onCreate(scope)}>
        {t('claudeCode.scenarios.hub.create')}
      </Button>
    </div>
  )
}
