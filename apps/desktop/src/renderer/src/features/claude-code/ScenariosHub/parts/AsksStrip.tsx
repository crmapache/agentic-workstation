import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'

import styles from '../ScenariosHub.module.scss'
import type { AsksStripProps } from '../ScenariosHub.types'
import { runningRuns } from '../../scenarios-runs.utils'
import { useScenarioActions } from '../../scenarios.queries'

/**
 * Прогон, вставший на вопросе, - полосой наверху, а не строкой, которую ищут: это единственное
 * на экране, что ждёт человека, и оно может быть на любой из четырёх полос.
 */
export const AsksStrip = ({ project, live }: AsksStripProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions(project)
  const asking = runningRuns(live).filter((run) => run.state === 'blocked')
  const first = asking[0]

  if (!first) return null

  return (
    <div className={styles.asks}>
      <span className={styles.asksDot} aria-hidden />
      <span className={styles.asksText}>
        {t('claudeCode.scenarios.hub.asks', { count: asking.length })}
        <span className={styles.asksName}>{first.scenarioName}</span>
      </span>
      <Button variant="primary" size="sm" onClick={() => actions.openTab(first.id)}>
        {t('claudeCode.scenarios.hub.answer')}
      </Button>
    </div>
  )
}
