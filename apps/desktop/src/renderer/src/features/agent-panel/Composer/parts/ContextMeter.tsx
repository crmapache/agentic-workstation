import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { RingMeter } from '@agentic-workstation/ui/RingMeter'
import { fillTone } from '@agentic-workstation/ui/RingMeter.utils'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../Composer.module.scss'
import type { ContextMeterProps } from '../Composer.types'
import { formatTokens } from '../../panel.utils'

/**
 * Сколько окна контекста занято - кольцо с процентом в ряду кнопок поля, сразу за лупой:
 * оно про то, что уйдёт со следующим сообщением (в ACC - полоса над текстом поля). Подписи
 * нет - что это контекст, говорят подсказка и место. Тон ступенями от зелёного к красному:
 * красное - скоро CLI сожмёт разговор сам. Точные цифры - в подсказке.
 */
export const ContextMeter = ({ conversation }: ContextMeterProps) => {
  const { t } = useTranslation()
  const { contextTokens, contextWindow } = conversation.usage
  const share = contextWindow > 0 ? contextTokens / contextWindow : 0
  // Ступени, как в ACC: до половины - зелёная, до 70% - жёлтая, до 85% - оранжевая, дальше
  // красная - скоро CLI сожмёт разговор сам. Та же шкала у контекста на телефоне.
  const tone = fillTone(share * 100)
  const hint =
    contextWindow > 0
      ? t('agentPanel.context.hint', {
          used: formatTokens(contextTokens),
          total: formatTokens(contextWindow),
        })
      : t('agentPanel.context.empty')

  return (
    <Tooltip label={hint} placement="top">
      <span className={styles.contextMeter} role="img" tabIndex={0} aria-label={hint}>
        <RingMeter value={share * 100} tone={tone} label={t('agentPanel.context.label')} />
        <span className={clsx(styles.contextValue, styles[tone])}>
          {t('agentPanel.context.percent', { value: Math.round(share * 100) })}
        </span>
      </span>
    </Tooltip>
  )
}
