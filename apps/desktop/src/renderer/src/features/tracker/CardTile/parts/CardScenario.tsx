import { Workflow, AlarmClock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import styles from '../CardTile.module.scss'
import type { CardScenarioProps } from '../CardTile.types'
import { useRunBadge, useScenarioName } from '../../tracker.hooks'

/**
 * Подвал карточки (ADR 0183): сценарий и его прогон строкой через линию во всю ширину. Длинное
 * имя режется многоточием, а состояние прогона стоит справа и видно всегда; будильник на месте
 * значка сценария - он запускается в срок.
 */
export const CardScenario = ({ card }: CardScenarioProps) => {
  const { t } = useTranslation()
  const name = useScenarioName(card.scenario)
  const run = useRunBadge(card.run)

  if (!card.scenario) return null

  return (
    <div className={styles.footer}>
      {card.autoRun ? (
        <AlarmClock
          className={styles.footerIcon}
          role="img"
          aria-label={t('tracker.autoRun.badge')}
        />
      ) : (
        <Workflow className={styles.footerIcon} aria-hidden />
      )}
      <span className={styles.scenarioName} data-case={letterCase(name)}>
        {name}
      </span>
      {run && (
        <Badge tone={run.tone} variant="status" size="sm">
          {run.label}
        </Badge>
      )}
    </div>
  )
}
