import { ChevronLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'

import { stepFacts } from '../scenarios-run.utils'
import { stepWorked } from '../scenarios-timeline.utils'
import { useStepLog } from '../scenarios.queries'
import { useScenariosStore } from '../scenarios.store'
import styles from './ScenarioStepLog.module.scss'
import type { ScenarioStepLogProps } from './ScenarioStepLog.types'
import { StepLogFeed } from './parts/StepLogFeed'

/**
 * Лог шага (StepLog в ACC) - весь таб вместо ленты прогона: шаг - обычный разговор CLI, и
 * честно показать, что он сделал, - показать его как разговор, той же лентой. Шаг ищется в
 * записи заново на каждой отрисовке: идущий шаг кончится, пока лог открыт, и его итог - ровно
 * то, ради чего лог открывали.
 */
export const ScenarioStepLog = ({ project, run, page }: ScenarioStepLogProps) => {
  const { t } = useTranslation()
  const setPage = useScenariosStore((store) => store.setPage)
  const { data, isLoading } = useStepLog(project, run.id, page.key, page.conversationId)
  const step = run.steps.find((one) => one.key === page.key)
  // Шаг, что ещё идёт, без цифр времени: цифре, которая бежит, не место в строке, что стоит.
  const facts = step
    ? stepFacts(step.finishedAt > 0 ? stepWorked(step, step.finishedAt) : 0, step.tokens, step.cost)
    : ''

  const handleBack = () => setPage(run.id, { kind: 'timeline' })

  return (
    <div className={styles.scenarioStepLog}>
      <div className={styles.head}>
        <IconButton
          icon={ChevronLeft}
          label={t('claudeCode.scenarios.log.back')}
          onClick={handleBack}
        />
        <div className={styles.titles}>
          <span className={styles.title}>{t('claudeCode.scenarios.log.step')}</span>
          {step && <span className={styles.hint}>{step.title}</span>}
        </div>
        {facts && <span className={styles.facts}>{facts}</span>}
      </div>
      {isLoading ? (
        <div className={styles.empty}>{t('claudeCode.scenarios.log.loading')}</div>
      ) : !data?.found || !data.feed || data.feed.items.length === 0 ? (
        <div className={styles.empty}>{t('claudeCode.scenarios.log.missing')}</div>
      ) : (
        <StepLogFeed project={project} runId={run.id} page={page} feed={data.feed} />
      )}
    </div>
  )
}
