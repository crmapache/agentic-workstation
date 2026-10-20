import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { RunSummary } from '@shared/claude-scenario-runs'

import { useNow } from '../clock.hooks'
import { pastRuns, runMarks, runningRuns } from '../scenarios-runs.utils'
import { RUNS_PAGE, CLOCK_TICK_MS } from '../scenarios.constants'
import { useScenarioActions } from '../scenarios.queries'
import { useScenariosHub, useScenariosStore } from '../scenarios.store'
import type { ScenariosConfirm } from '../scenarios.types'
import styles from './ScenarioRuns.module.scss'
import type { ScenarioRunsProps } from './ScenarioRuns.types'
import { LiveRunCard } from './parts/LiveRunCard'
import { PastRunsTable } from './parts/PastRunsTable'
import { RunsHeading } from './parts/RunsHeading'

/**
 * Полоса прогонов хаба (RunsBand в ACC): что идёт - карточками с кнопками, что кончилось -
 * таблицей. Идущий прогон - то, с чем что-то делают (ответить, придержать, оборвать), а
 * законченный сравнивают с десятком других: когда, сколько шёл, во что обошёлся - вниз по
 * колонке, а не поперёк строки. Таблица раскрывается экранами.
 */
export const ScenarioRuns = ({ project, view, live }: ScenarioRunsProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions(project)
  const { shownRuns } = useScenariosHub(project.rootPath)
  const updateHub = useScenariosStore((store) => store.updateHub)
  const going = useMemo(() => runningRuns(live), [live])
  const finished = useMemo(() => pastRuns(view.runs, live), [view.runs, live])
  const marks = useMemo(() => runMarks(going), [going])
  // Часы тикают, только пока над таблицей есть карточки.
  const now = useNow(going.length > 0, CLOCK_TICK_MS)
  const path = project.rootPath

  const confirm = (what: ScenariosConfirm) =>
    updateHub(path, () => ({ over: { kind: 'confirm', what } }))
  const handleOpen = (runId: string) => void actions.openTab(runId)
  const handleStop = (run: RunSummary) =>
    confirm({ kind: 'stopRun', runId: run.id, name: run.scenarioName })
  const handleDelete = (run: RunSummary) =>
    confirm({ kind: 'deleteRun', runId: run.id, name: run.scenarioName })
  const handleStar = (run: RunSummary) => void actions.starRun(run.id, !run.starred)
  // Раскрытое только растёт: кончившийся прогон не сворачивает историю под рукой.
  const handleMore = () => updateHub(path, (hub) => ({ shownRuns: hub.shownRuns + RUNS_PAGE }))
  const handleFewer = () => updateHub(path, () => ({ shownRuns: RUNS_PAGE }))

  return (
    <div className={styles.scenarioRuns}>
      <section className={styles.section}>
        <RunsHeading
          label={t('claudeCode.scenarios.runs.running')}
          note={going.length > 1 ? t('claudeCode.scenarios.runs.runningNote') : ''}
        />
        {going.length === 0 ? (
          <div className={styles.empty}>{t('claudeCode.scenarios.runs.nothingRunning')}</div>
        ) : (
          <div className={styles.cards}>
            {going.map((run) => (
              <LiveRunCard
                key={run.id}
                run={run}
                mark={marks[run.id] ?? ''}
                now={now}
                onOpen={handleOpen}
                onControl={actions.control}
                onStop={handleStop}
              />
            ))}
          </div>
        )}
      </section>
      <section className={styles.section}>
        <RunsHeading
          label={t('claudeCode.scenarios.runs.past')}
          note={t('claudeCode.scenarios.runs.newestFirst')}
        />
        {finished.length === 0 ? (
          <div className={styles.empty}>{t('claudeCode.scenarios.runs.noRuns')}</div>
        ) : (
          <PastRunsTable
            runs={finished}
            shown={shownRuns}
            now={now}
            onOpen={handleOpen}
            onStar={handleStar}
            onDelete={handleDelete}
            onMore={handleMore}
            onFewer={handleFewer}
          />
        )}
      </section>
    </div>
  )
}
