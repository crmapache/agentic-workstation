import { useTranslation } from 'react-i18next'

import styles from '../ScenarioRuns.module.scss'
import type { RunLimitLineProps } from '../ScenarioRuns.types'
import { limitWords } from '../../scenarios-run.utils'

/** Прогон пережидает лимит, на который ни у одного аккаунта нет места: чей и когда пойдёт сам. */
export const RunLimitLine = ({ limit }: RunLimitLineProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.limit}>
      <span className={styles.limitLabel}>{t('claudeCode.scenarios.run.limit.label')}</span>
      <span className={styles.limitText}>{limitWords(t, limit)}</span>
    </div>
  )
}
