import { useTranslation } from 'react-i18next'

import { Badge } from '@amazing-ide/ui/Badge'

import { STATE_TONES } from './ScenarioStatePill.constants'
import type { ScenarioStatePillProps } from './ScenarioStatePill.types'

/**
 * Плашка состояния прогона или шага (StatePill в ACC): точка тона и слово. Показание, а не
 * действие: на карточке прогона стоит концом строки показаний. Прогон на лимите - своё слово.
 */
export const ScenarioStatePill = (props: ScenarioStatePillProps) => {
  const { t } = useTranslation()
  const label = props.limited
    ? t('claudeCode.scenarios.states.limit')
    : props.of === 'run'
      ? t(`claudeCode.scenarios.states.${props.state}`)
      : t(`claudeCode.scenarios.stepStates.${props.state}`)

  return (
    <Badge tone={props.limited ? 'accent' : (STATE_TONES[props.state] ?? 'neutral')}>{label}</Badge>
  )
}
