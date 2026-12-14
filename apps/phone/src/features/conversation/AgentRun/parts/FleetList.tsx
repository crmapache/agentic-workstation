import { useTranslation } from 'react-i18next'

import styles from '../AgentRun.module.scss'
import type { FleetListProps } from '../AgentRun.types'
import { FleetAgentRow } from './FleetAgentRow'

/**
 * Что внутри workflow, как в панели IDE: счёт агентов, фазы и в них агенты строками - видеть
 * девять разом важнее, чем по карточке на каждого; строки log() скрипта - под агентами.
 */
export const FleetList = ({ fleet, live, now, onOpen }: FleetListProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.fleet}>
      <div className={styles.head}>
        <span>{t('agentRun.agents', { count: fleet.total })}</span>
        <span className={styles.counts}>
          {live && fleet.running > 0 && (
            <span className={styles.running}>
              {t('agentRun.running', { count: fleet.running })}
            </span>
          )}
          {fleet.done > 0 && <span>{t('agentRun.done', { count: fleet.done })}</span>}
          {fleet.failed > 0 && (
            <span className={styles.failed}>{t('agentRun.failed', { count: fleet.failed })}</span>
          )}
        </span>
      </div>
      {fleet.phases.map((phase) => (
        <section key={phase.key} className={styles.phase}>
          {/* Безымянная группа - агенты вне phase(): придуманный заголовок назвал бы то, чего скрипт не называл. */}
          {phase.title && <h4 className={styles.phaseTitle}>{phase.title}</h4>}
          {phase.agents.map((agent) => (
            <FleetAgentRow key={agent.index} agent={agent} live={live} now={now} onOpen={onOpen} />
          ))}
        </section>
      ))}
      {fleet.log.map((line, index) => (
        <p key={index} className={styles.log}>
          {line}
        </p>
      ))}
    </div>
  )
}
