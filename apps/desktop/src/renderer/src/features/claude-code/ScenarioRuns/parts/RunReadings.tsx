import { useTranslation } from 'react-i18next'

import styles from '../ScenarioRuns.module.scss'
import type { RunReadingsProps } from '../ScenarioRuns.types'
import { formatCost, formatTokens, formatDuration } from '../../claude.utils'
import { runWorked } from '../../scenarios-timeline.utils'
import { ScenarioStatePill } from '../../ScenarioStatePill/ScenarioStatePill'

/**
 * Показания идущего прогона: сколько он на самом деле работал (пауза и вопрос, ждущий человека,
 * часы не двигают), токены, деньги - и плашка состояния концом строки: это показание, а не
 * действие, ей место в углу, а не в ряду кнопок.
 */
export const RunReadings = ({ run, now }: RunReadingsProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.readings}>
      <span className={styles.reading}>
        <span className={styles.readingKey}>{t('claudeCode.scenarios.runs.active')}</span>
        <span className={styles.readingValue}>{formatDuration(runWorked(run, now))}</span>
      </span>
      {run.tokens > 0 && (
        <span className={styles.reading}>
          <span className={styles.readingKey}>{t('claudeCode.scenarios.runs.tokens')}</span>
          <span className={styles.readingValue}>{formatTokens(run.tokens)}</span>
        </span>
      )}
      {run.cost > 0 && (
        <span className={styles.reading}>
          <span className={styles.readingKey}>{t('claudeCode.scenarios.runs.cost')}</span>
          <span className={styles.readingValue}>{formatCost(run.cost)}</span>
        </span>
      )}
      <span className={styles.readingsState}>
        <ScenarioStatePill of="run" state={run.state} limited={run.limit !== null} />
      </span>
    </div>
  )
}
