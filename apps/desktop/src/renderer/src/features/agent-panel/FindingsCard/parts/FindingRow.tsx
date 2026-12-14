import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'

import { OUTCOME_KEYS, OUTCOME_TONES } from '../FindingsCard.constants'
import styles from '../FindingsCard.module.scss'
import type { FindingRowProps } from '../FindingsCard.types'
import { findingPlace } from '../FindingsCard.utils'
import { Markdown } from '../../Markdown/Markdown'

/**
 * Одна находка: место и метки в шапке, утверждение всегда видно, доказательство - по
 * нажатию. Свёрнута по умолчанию: доказательство длиннее всего, и ревью из десяти
 * находок иначе похоронило бы под собой разговор.
 */
export const FindingRow = ({ finding }: FindingRowProps) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const outcome = finding.outcome
  const unconfirmed = t('agentPanel.agents.findings.unconfirmed')

  const handleToggle = () => setIsOpen((value) => !value)

  return (
    <div className={styles.finding}>
      <Disclosure expanded={isOpen} onClick={handleToggle}>
        <span className={styles.place}>{findingPlace(finding)}</span>
        {finding.category && (
          <Badge variant="soft" tone="neutral">
            {finding.category}
          </Badge>
        )}
        {/* PLAUSIBLE - проверка не подтвердила: читать это как установленный факт и есть ошибка. */}
        {finding.verdict === 'PLAUSIBLE' && (
          <span className={styles.maybe} data-case={letterCase(unconfirmed)}>
            {unconfirmed}
          </span>
        )}
        {outcome && (
          <Badge variant="soft" tone={OUTCOME_TONES[outcome]}>
            {t(OUTCOME_KEYS[outcome])}
          </Badge>
        )}
      </Disclosure>
      <div className={styles.summary}>
        <Markdown text={finding.shortSummary ?? finding.summary} tinted />
      </div>
      {isOpen && (
        <div className={styles.details}>
          {/* Путь целиком: в шапке только имя, а два файла с одним именем различимы лишь здесь. */}
          <div className={styles.file}>
            {finding.line === undefined ? finding.file : `${finding.file}:${finding.line}`}
          </div>
          {finding.shortSummary && <Markdown text={finding.summary} tinted />}
          <Markdown text={finding.failureScenario} tinted />
        </div>
      )}
    </div>
  )
}
