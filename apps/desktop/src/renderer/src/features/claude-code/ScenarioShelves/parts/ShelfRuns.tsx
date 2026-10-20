import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { ROW_RUNS_SHOWN } from '../ScenarioShelves.constants'
import styles from '../ScenarioShelves.module.scss'
import type { ShelfRunsProps } from '../ScenarioShelves.types'
import { runTone } from '../../scenarios-runs.utils'

/**
 * Что этот сценарий гоняет прямо сейчас - под своей чертой: работающий сценарий не то же, что
 * просто записанный. Каждый прогон - дверь в его вкладку; какой именно - метка из ответа.
 */
export const ShelfRuns = ({ runs, marks, onOpen }: ShelfRunsProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.runs}>
      {runs.slice(0, ROW_RUNS_SHOWN).map((run) => {
        const tone = runTone(run)
        const mark = marks[run.id]

        return (
          <button key={run.id} type="button" className={styles.run} onClick={() => onOpen(run.id)}>
            <span
              className={clsx(
                styles.runDot,
                tone === 'attention' && styles.runDotAsks,
                tone === 'idle' && styles.runDotIdle,
              )}
              aria-hidden
            />
            {mark && <span className={styles.runMark}>{mark}</span>}
            <span>
              {run.state === 'blocked'
                ? t('claudeCode.scenarios.states.blocked')
                : t('claudeCode.scenarios.runs.cards', { done: run.done, total: run.total })}
            </span>
          </button>
        )
      })}
      <span className={styles.runsCount}>
        {t('claudeCode.scenarios.shelves.runningHere', { count: runs.length })}
      </span>
    </div>
  )
}
