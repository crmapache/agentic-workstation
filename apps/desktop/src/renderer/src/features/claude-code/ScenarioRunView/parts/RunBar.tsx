import { useTranslation } from 'react-i18next'

import { isRunFinished } from '@shared/claude-scenario-runs'

import styles from '../ScenarioRunView.module.scss'
import type { RunBarProps } from '../ScenarioRunView.types'
import { roadMoodOf } from '../ScenarioRunView.utils'
import { formatCost, formatTokens, formatDuration } from '../../claude.utils'
import { roadOf, roadWidth } from '../../scenarios-road.utils'
import { runWorked } from '../../scenarios-timeline.utils'
import { ScenarioRoadmap } from '../../ScenarioRoadmap/ScenarioRoadmap'
import { ScenarioStatePill } from '../../ScenarioStatePill/ScenarioStatePill'

/**
 * Полоса под шапкой: дорога карточек вместо «6/6 cards», время работы (без пауз и вопросов
 * человеку - «took» у законченного), токены, деньги и плашка состояния в дальнем конце.
 * Три показания держатся вместе: строка, рвущаяся между ними, читалась двумя.
 */
export const RunBar = ({ run, now }: RunBarProps) => {
  const { t } = useTranslation()
  const isOver = isRunFinished(run.state)
  const stops = roadOf(run)

  return (
    <div className={styles.bar}>
      <div
        className={styles.road}
        // eslint-disable-next-line no-restricted-syntax -- дорога занимает ровно свою ширину (число кружков приходит с прогоном), иначе показания уехали бы в дальний конец
        style={{ flexBasis: roadWidth(stops.length) }}>
        <ScenarioRoadmap stops={stops} mood={roadMoodOf(run.state)} />
      </div>
      <div className={styles.readings}>
        <span className={styles.reading}>
          <span className={styles.readingKey}>
            {isOver ? t('claudeCode.scenarios.run.took') : t('claudeCode.scenarios.run.active')}
          </span>
          <span className={styles.readingValue}>{formatDuration(runWorked(run, now))}</span>
        </span>
        {run.tokens > 0 && (
          <span className={styles.reading}>
            <span className={styles.readingKey}>{t('claudeCode.scenarios.run.tokens')}</span>
            <span className={styles.readingValue}>{formatTokens(run.tokens)}</span>
          </span>
        )}
        {run.cost > 0 && (
          <span className={styles.reading}>
            <span className={styles.readingKey}>{t('claudeCode.scenarios.run.cost')}</span>
            <span className={styles.readingValue}>{formatCost(run.cost)}</span>
          </span>
        )}
      </div>
      <span className={styles.barState}>
        <ScenarioStatePill of="run" state={run.state} limited={!isOver && Boolean(run.limit)} />
      </span>
    </div>
  )
}
