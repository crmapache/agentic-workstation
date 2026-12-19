import { useTranslation } from 'react-i18next'

import { modelHasFastMode } from '@shared/fast-mode'

import { Switch } from '@agentic-workstation/ui/Switch'

import styles from '../PresetScreen.module.scss'
import type { PresetPartProps } from '../PresetScreen.types'
import { useModelCatalog, usePanelCapabilities } from '../../panel.queries'

/**
 * Быстрый режим пресета (ADR 0248) - переключатель под режимом, только у провайдера, который его
 * умеет. Выключенный пресет режим выключает: пресет описывает настройку целиком. У модели
 * пресета быстрого режима нет - переключатель погашен и выключен, причина - в строке под ним.
 */
export const PresetFast = ({ preset, onChange }: PresetPartProps) => {
  const { t } = useTranslation()
  const catalog = useModelCatalog()
  const { fastMode } = usePanelCapabilities()
  const offered = modelHasFastMode(catalog, preset.model)

  if (!fastMode) return null

  return (
    <div className={styles.switchRow}>
      <Switch
        label={t('agentPanel.presets.fast')}
        description={
          offered ? t('agentPanel.presets.fastSub') : t('agentPanel.presets.fastNoModel')
        }
        checked={preset.fast && offered}
        disabled={!offered}
        onChange={(fast) => onChange({ fast })}
      />
    </div>
  )
}
