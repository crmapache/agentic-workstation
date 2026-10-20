import type { RunStep } from '@shared/claude-scenario-runs'
import { isRunFinished } from '@shared/claude-scenario-runs'

import { useRunMark, useRunPlace, useToldInView } from '../ScenarioRunView.hooks'
import styles from '../ScenarioRunView.module.scss'
import type { RunPageProps } from '../ScenarioRunView.types'
import { openingOf } from '../ScenarioRunView.utils'
import { useNow } from '../../clock.hooks'
import { lastToldAt } from '../../scenarios-run.utils'
import { CLOCK_TICK_MS } from '../../scenarios.constants'
import { useScenariosStore } from '../../scenarios.store'
import { ScenarioRunComposer } from '../../ScenarioRunComposer/ScenarioRunComposer'
import { ScenarioRunTimeline } from '../../ScenarioRunTimeline/ScenarioRunTimeline'
import { EndBanner } from './EndBanner'
import { LimitStrip } from './LimitStrip'
import { RunBar } from './RunBar'
import { RunHeader } from './RunHeader'
import { RunQuestionCard } from './RunQuestionCard'

/**
 * Страница ленты прогона, как стол ACC: шапка с кнопками, полоса с дорогой и показаниями, ниже
 * прокрутка - итог законченного, лимит, вопрос, таймлайн, - и поле главному потоку внизу.
 * Часы тикают, только пока прогон идёт: у законченного всё - разность двух штампов.
 */
export const RunPage = ({ project, run }: RunPageProps) => {
  const isOver = isRunFinished(run.state)
  const now = useNow(!isOver, CLOCK_TICK_MS)
  const mark = useRunMark(project, run.id)
  const setPage = useScenariosStore((store) => store.setPage)
  const { scrollerRef, contentRef, handleScroll } = useRunPlace(run.id, openingOf(run))

  useToldInView(scrollerRef, lastToldAt(run.notes))

  const handleOpenLog = (step: RunStep) =>
    setPage(run.id, { kind: 'log', key: step.key, conversationId: step.conversationId })

  return (
    <div className={styles.scenarioRunView}>
      <RunHeader project={project} run={run} mark={mark} />
      <RunBar run={run} now={now} />
      <div ref={scrollerRef} className={styles.body} onScroll={handleScroll}>
        <div ref={contentRef} className={styles.content}>
          {isOver && <EndBanner project={project} run={run} />}
          {!isOver && run.error && <div className={styles.error}>{run.error}</div>}
          {!isOver && run.limit && <LimitStrip limit={run.limit} />}
          {!isOver && run.question && (
            <RunQuestionCard project={project} runId={run.id} question={run.question} />
          )}
          <ScenarioRunTimeline run={run} now={now} onOpenLog={handleOpenLog} />
        </div>
      </div>
      <ScenarioRunComposer project={project} run={run} />
    </div>
  )
}
