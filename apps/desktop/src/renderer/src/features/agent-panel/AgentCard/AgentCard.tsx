import { memo, useState } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'

import { agentHead, isWorkflow } from '../agents.utils'
import { AgentLog } from '../AgentLog/AgentLog'
import styles from './AgentCard.module.scss'
import type { AgentCardProps } from './AgentCard.types'
import { hasBody, errandOf } from './AgentCard.utils'
import { AgentDuration } from './parts/AgentDuration'

/**
 * Запуск субагента или флота workflow строкой разговора: чип AGENT или WORKFLOW, тип,
 * поручение и тикающее время. Свёрнута всегда, даже живая: смотреть агента в работе -
 * дело чипа потока над лентой; раскрытая - задание целиком и журнал агента с отчётом. Пока
 * модель пишет вызов, чип дышит, а на месте типа и поручения - подпись «пишется» (ADR 0225).
 */
export const AgentCard = memo(({ tool, steps }: AgentCardProps) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const canOpen = hasBody(tool, steps)
  const errand = errandOf(tool)
  const isFailed = tool.status === 'error' || tool.status === 'denied'
  const head = agentHead(tool)
  const writingNote = head.writing ? t('agentPanel.agents.writing') : ''

  const handleToggle = () => setIsOpen((value) => !value)
  const chip = isWorkflow(tool)
    ? t('agentPanel.agents.chipWorkflow')
    : t('agentPanel.agents.chipAgent')

  return (
    <div className={styles.agentCard}>
      <Disclosure
        expanded={isOpen && canOpen}
        disabled={!canOpen}
        data-case={letterCase(head.type || head.description || writingNote)}
        onClick={handleToggle}>
        <span
          className={clsx(
            styles.chip,
            isFailed && styles.chipFailed,
            tool.drafting && styles.chipWriting,
          )}
          data-case={letterCase(chip)}>
          {chip}
        </span>
        {head.type && (
          <span className={clsx(styles.type, isFailed && styles.failed)}>{head.type}</span>
        )}
        {/* Поручение стоит в шапке и пока агент работает: «чем он занят» - единственное, что
            стоит читать в ряду из нескольких агентов; что он идёт, говорит тикающее время. */}
        <span className={clsx(styles.description, head.writing && styles.writingNote)}>
          {head.writing ? writingNote : head.description}
        </span>
        {!tool.drafting && <AgentDuration tool={tool} />}
      </Disclosure>
      {isOpen && canOpen && (
        <div className={styles.body}>
          {errand && (
            <section className={styles.errand}>
              <div className={styles.caption}>{t('agentPanel.agents.errand')}</div>
              <div className={styles.prompt}>{errand}</div>
            </section>
          )}
          {/* Пока модель пишет вызов, журнала нет: агент не запущен (ADR 0225). */}
          {!tool.drafting && <AgentLog tool={tool} steps={steps} />}
        </div>
      )}
    </div>
  )
})

AgentCard.displayName = 'AgentCard'
