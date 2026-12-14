import { useTranslation } from 'react-i18next'

import { isDroppedAgent } from '@agentic-workstation/feed-rules/agent-run'
import { Modal } from '@agentic-workstation/ui/Modal'
import { Section } from '@agentic-workstation/ui/Section'

import { useFleetTranscript } from '../AgentRun.hooks'
import styles from '../AgentRun.module.scss'
import type { FleetAgentSheetProps } from '../AgentRun.types'
import { factsText } from '../AgentRun.utils'
import { PathText } from '../../../../shell/PathText/PathText'

/**
 * Окно агента флота, как окно агента в панели IDE: задание целиком, его шаги и что он вернул, в
 * шапке - те же факты, что в строке. Запись с диска IDE важнее превью отчёта; пока её нет - на
 * экране превью, и окно говорит, что это оно.
 */
export const FleetAgentSheet = ({ agent, live, now, reader, onClose }: FleetAgentSheetProps) => {
  const { t } = useTranslation()
  const { data, isLoading } = useFleetTranscript(reader, agent)
  const transcript = data?.found ? data : null
  const prompt = transcript?.prompt || agent.prompt
  const output = transcript?.output || agent.result
  const steps = transcript?.steps ?? []
  // Причина падения - в теле целиком: в шапке она читалась бы дважды.
  const facts = factsText(t, agent, now, {
    dropped: isDroppedAgent(agent.state, live),
    withError: false,
  })
  const description = [facts, agent.model].filter(Boolean).join(' · ')

  return (
    <Modal
      open
      title={agent.label}
      description={description || undefined}
      closeLabel={t('common.close')}
      closeSize="touch"
      onClose={onClose}>
      <div className={styles.sheet}>
        {agent.error && <p className={styles.error}>{agent.error}</p>}
        {prompt && (
          <Section size="sm" title={t('agentRun.errand')}>
            <p className={styles.text}>
              <PathText text={prompt} />
            </p>
          </Section>
        )}
        {steps.length > 0 && (
          <Section size="sm" title={t('agentRun.steps')}>
            <ul className={styles.steps}>
              {steps.map((step, index) => (
                <li key={index}>
                  <PathText text={step} />
                </li>
              ))}
            </ul>
          </Section>
        )}
        {output && (
          <Section size="sm" title={t('agentRun.returned')}>
            <p className={styles.text}>
              <PathText text={output} />
            </p>
          </Section>
        )}
        {transcript?.truncated && <p className={styles.note}>{t('agentRun.cut')}</p>}
        {data && !data.found && <p className={styles.note}>{t('agentRun.noTranscript')}</p>}
        {isLoading && !output && <p className={styles.note}>{t('agentRun.reading')}</p>}
      </div>
    </Modal>
  )
}
