import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { useResourceUsage } from '../status-bar.queries'
import { StatusDivider } from '../StatusDivider/StatusDivider'
import styles from './ResourceUsage.module.scss'
import { formatMemory } from './ResourceUsage.utils'

/**
 * Процессор и память, которые IDE занимает прямо сейчас, - все её процессы вместе.
 * Цифры те же, что в «Мониторинге системы». Память не измерилась - виден только процессор.
 */
export const ResourceUsage = () => {
  const { t } = useTranslation()
  const { data: usage } = useResourceUsage()

  if (!usage) return null

  const memory = usage.memoryBytes === null ? null : formatMemory(usage.memoryBytes)

  return (
    <Tooltip label={t('statusBar.usageHint')} placement="top">
      <span
        className={styles.usage}
        data-align-ignore="метрики справа и путь слева - разные группы на краях строки состояния: каждая стоит по центру строки по своим буквам, общая базовая линия с путём из строчных им не нужна">
        <span className={styles.metric}>
          {t('statusBar.cpu')}
          <span className={clsx(styles.value, styles.percent)}>
            {t('statusBar.cpuValue', { value: Math.round(usage.cpuPercent) })}
          </span>
        </span>
        <StatusDivider />
        {memory && (
          <span className={styles.metric}>
            {t('statusBar.memory')}
            <span className={clsx(styles.value, styles.memory)}>
              {t(`statusBar.memoryValue.${memory.unit}`, { value: memory.value })}
            </span>
          </span>
        )}
      </span>
    </Tooltip>
  )
}
