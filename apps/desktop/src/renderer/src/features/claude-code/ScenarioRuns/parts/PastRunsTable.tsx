import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'

import styles from '../ScenarioRuns.module.scss'
import type { PastRunsTableProps } from '../ScenarioRuns.types'
import { RUNS_PAGE } from '../../scenarios.constants'
import { PastRunRow } from './PastRunRow'

/**
 * Прошлые прогоны таблицей, свежие сверху и экран за экраном: сценарий на часах оставляет прогон
 * каждое утро. «Ещё N» и «Свернуть» - внутри таблицы, в её нижней строке: рука уже там, а ради
 * сворачивания листать тридцать строк наверх - то, от чего таблица и режется.
 */
export const PastRunsTable = ({
  runs,
  shown,
  now,
  onOpen,
  onStar,
  onDelete,
  onMore,
  onFewer,
}: PastRunsTableProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.table}>
      <div className={clsx(styles.tableRow, styles.tableHead)}>
        <span className={styles.colRun}>{t('claudeCode.scenarios.runs.table.run')}</span>
        <span className={styles.colStarted}>{t('claudeCode.scenarios.runs.table.started')}</span>
        <span className={styles.colFinished}>{t('claudeCode.scenarios.runs.table.finished')}</span>
        <span className={styles.colTook}>{t('claudeCode.scenarios.runs.table.took')}</span>
        <span className={styles.colCost}>{t('claudeCode.scenarios.runs.table.cost')}</span>
        <span className={styles.colState}>{t('claudeCode.scenarios.runs.table.state')}</span>
        <span className={styles.colStar} />
        <span className={styles.colDrop} />
      </div>
      {runs.slice(0, shown).map((run) => (
        <PastRunRow
          key={run.id}
          run={run}
          now={now}
          onOpen={onOpen}
          onStar={onStar}
          onDelete={onDelete}
        />
      ))}
      {runs.length > RUNS_PAGE && (
        <div className={styles.tableFoot}>
          {runs.length > shown && (
            <Button variant="ghost" size="sm" onClick={onMore}>
              {t('claudeCode.scenarios.runs.more', { count: runs.length - shown })}
            </Button>
          )}
          {shown > RUNS_PAGE && (
            <Button variant="ghost" size="sm" onClick={onFewer}>
              {t('claudeCode.scenarios.runs.fewer')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
