import { useState } from 'react'
import { ScrollText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { stepWorked } from '@agentic-workstation/feed-rules/run-clock'
import type { RunWire, RunStepWire } from '@agentic-workstation/remote-protocol/wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../RunScreen.module.scss'
import { begun, stagesOf, stepWords } from '../RunScreen.utils'
import { STEP_TONES } from '../../../../lib/status.constants'
import { costText, durationText } from '../../../../lib/time.utils'

/**
 * Шаг дорожки: заголовок, сколько работал, цена и состояние; итог по нажатию и журнал карточки -
 * у начатого шага.
 */
const Step = ({
  step,
  worked,
  onOpenLog,
}: {
  step: RunStepWire
  /** Сколько шаг работает или работал; не начат - null. */
  worked: number | null
  onOpenLog: (key: string) => void
}) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const words = stepWords(step)

  return (
    <div className={styles.step}>
      <div className={styles.stepRow}>
        <div className={styles.stepMain}>
          <Disclosure
            size="touch"
            expanded={isOpen}
            disabled={!words}
            onClick={() => setIsOpen((open) => !open)}>
            <span className={styles.stepTitle} data-case={letterCase(step.title)}>
              {step.pass > 1 ? t('run.pass', { title: step.title, pass: step.pass }) : step.title}
            </span>
            {worked !== null && <span className={styles.stepCost}>{durationText(t, worked)}</span>}
            {step.cost > 0 && <span className={styles.stepCost}>{costText(step.cost)}</span>}
            <Badge tone={STEP_TONES[step.state] ?? 'neutral'}>
              {t(`stepState.${step.state}`, { defaultValue: step.state })}
            </Badge>
          </Disclosure>
        </div>
        {begun(step) && (
          <IconButton
            icon={ScrollText}
            size="touch"
            label={t('run.openLog')}
            onClick={() => onOpenLog(step.key)}
          />
        )}
      </div>
      {isOpen && words && <p className={styles.stepWords}>{words}</p>}
    </div>
  )
}

/**
 * Дорожка прогона: этапы по порядку, под каждым - его шаги с состоянием и итогом; у начатого
 * шага - его журнал (разговор карточки).
 */
export const RunSteps = ({
  run,
  now,
  onOpenLog,
}: {
  run: RunWire
  /** Сейчас по часам IDE: время идущего шага. */
  now: number
  onOpenLog: (key: string) => void
}) => {
  const { t } = useTranslation()
  const stages = stagesOf(run)

  return (
    <Section
      size="sm"
      title={t('run.roadmap')}
      description={stages.length === 0 ? t('run.noSteps') : undefined}>
      <div className={styles.stages}>
        {stages.map((stage) => (
          <div key={stage.id} className={styles.stage}>
            <h4 className={styles.stageTitle}>{stage.title}</h4>
            {stage.steps.length === 0 ? (
              <p className={styles.muted}>{t('run.stageWaiting')}</p>
            ) : (
              stage.steps.map((step) => (
                <Step
                  key={step.key}
                  step={step}
                  worked={step.startedAt > 0 ? stepWorked(step, now, run) : null}
                  onOpenLog={onOpenLog}
                />
              ))
            )}
          </div>
        ))}
      </div>
    </Section>
  )
}
