import { useTranslation } from 'react-i18next'

import styles from '../ScenarioEditor.module.scss'
import type { RunsOnProps } from '../ScenarioEditor.types'
import {
  modeTone,
  shownMode,
  modeOptions,
  effortOptions,
  fallbackOption,
} from '../ScenarioEditor.utils'
import { ChoicePicker } from './ChoicePicker'
import { ModelChoice } from './ModelChoice'

/**
 * MODEL, EFFORT и MODE головы или карточки. Пусто у головы - как новая вкладка (с закреплением
 * в Settings), у карточки - как голова; у головы режим есть всегда. MODE окрашен, как под
 * полем ввода: режим отвечает за то, что агент делает без спроса, и это видно до чтения.
 */
export const RunsOn = ({ value, fallback, onChange }: RunsOnProps) => {
  const { t } = useTranslation()
  const empty = fallbackOption(t, fallback)
  const mode = shownMode(value.permissionMode, fallback)

  return (
    <div className={styles.chips}>
      <ModelChoice value={value.model} fallback={empty} onPick={(model) => onChange({ model })} />
      <ChoicePicker
        caption={t('claudeCode.status.effortCaption')}
        menuLabel={t('claudeCode.effort.menu')}
        value={value.effort}
        options={effortOptions(t, empty)}
        onPick={(effort) => onChange({ effort })}
      />
      <ChoicePicker
        caption={t('claudeCode.status.modeCaption')}
        menuLabel={t('claudeCode.status.modeCaption')}
        value={mode}
        tone={modeTone(mode)}
        options={modeOptions(t, fallback === 'head' ? empty : null, mode)}
        onPick={(permissionMode) => onChange({ permissionMode })}
      />
    </div>
  )
}
