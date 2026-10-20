import { SearchX } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@amazing-ide/ui/EmptyState'

import { useScenarioRun } from '../scenarios.queries'
import { useScenariosStore } from '../scenarios.store'
import { ScenarioStepLog } from '../ScenarioStepLog/ScenarioStepLog'
import styles from './ScenarioRunView.module.scss'
import type { ScenarioRunViewProps } from './ScenarioRunView.types'
import { RunPage } from './parts/RunPage'

/**
 * Вкладка одного прогона (ScenarioRunTab в ACC): лента прогона - этапы, шаги, слова головы и
 * человека, - а на месте ленты, целиком, лог одного шага. Запись прогона держит кэш (событие
 * приносит свежую), что открыто - стор: страница переживает взгляд на соседнюю вкладку.
 */
export const ScenarioRunView = ({ project, runId }: ScenarioRunViewProps) => {
  const { t } = useTranslation()
  const { data: run, isLoading } = useScenarioRun(project, runId)
  const page = useScenariosStore((store) => store.pages[runId])

  if (isLoading) {
    return (
      <div className={styles.scenarioRunView}>
        <div className={styles.waiting}>{t('claudeCode.scenarios.run.loading')}</div>
      </div>
    )
  }

  if (!run) {
    return (
      <div className={styles.scenarioRunView}>
        <EmptyState
          icon={SearchX}
          title={t('claudeCode.scenarios.run.missing')}
          description={t('claudeCode.scenarios.run.missingHint')}
        />
      </div>
    )
  }

  // Лог - весь таб, а не окно поверх ленты: шаг, прочитавший пол-репозитория, - страницы текста.
  if (page?.kind === 'log') return <ScenarioStepLog project={project} run={run} page={page} />

  return <RunPage project={project} run={run} />
}
