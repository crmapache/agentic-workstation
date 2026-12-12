import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import styles from '../AgentLog.module.scss'
import type { ProgressStepsProps } from '../AgentLog.types'
import { chipTone, toolChip } from '../../tool-icons'
import { CHIP_KEYS } from '../../ToolHead/ToolHead.constants'

/**
 * Шаги агента из task_progress, когда его строк в ленте нет: чип вида, как у вызова в журнале,
 * и что он делал словами CLI («Running Print word one»); без слов - имя инструмента. Одни имена
 * подряд («Bash, Bash, Bash») ничего не говорили о том, чем агент занят.
 */
export const ProgressSteps = ({ steps }: ProgressStepsProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.journal}>
      {steps.map((step, index) => {
        const chip = toolChip(step)

        return (
          <div
            key={index}
            className={styles.step}
            data-case={letterCase(step.activity || step.tool)}>
            <Badge tone={chipTone(chip)} variant="soft">
              {t(CHIP_KEYS[chip])}
            </Badge>
            <span className={styles.stepText}>{step.activity || step.tool}</span>
          </div>
        )
      })}
    </div>
  )
}
