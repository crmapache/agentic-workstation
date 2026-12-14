import { useTranslation } from 'react-i18next'

import { isClockFormat } from '@shared/clock'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Section } from '@agentic-workstation/ui/Section'
import { Slider } from '@agentic-workstation/ui/Slider'

import styles from '../SettingsDialog.module.scss'
import { clockChoices } from '../../clock-settings.utils'
import { shortcutLabel } from '../../../../lib/keys'
import { useIdePrefs, useSetIdePrefs } from '../../../../state/ide-prefs.queries'
import { TEXT_SIZE } from '../../../../state/text-size.constants'
import { useTextSizeStore } from '../../../../state/text-size.store'
import { PickRow } from './PickRow'
import { SettingRow } from './SettingRow'

/**
 * Раздел «Appearance»: размер текста всей IDE (ADR 0024) и формат часов (ADR 0206). Меняется
 * сразу, под пальцем, и окно под настройками не темнеет - результат видно на самой IDE; сброс
 * к 100% - в той же строке.
 */
export const AppearancePane = () => {
  const { t } = useTranslation()
  const textSize = useTextSizeStore((state) => state.textSize)
  const setTextSize = useTextSizeStore((state) => state.setTextSize)
  const resetTextSize = useTextSizeStore((state) => state.resetTextSize)
  const { clockFormat } = useIdePrefs()
  const setIdePrefs = useSetIdePrefs()

  const handleClock = (picked: string) => {
    if (isClockFormat(picked)) void setIdePrefs({ clockFormat: picked })
  }

  return (
    <Section
      title={t('settings.sections.appearance')}
      description={t('settings.appearanceDescription')}
      help={
        <HelpButton
          label={t('settings.textSize.helpLabel')}
          title={t('settings.textSize.label')}
          text={t('settings.textSize.hint', {
            bigger: shortcutLabel('⌘+'),
            smaller: shortcutLabel('⌘−'),
            reset: shortcutLabel('⌘0'),
          })}
          closeLabel={t('common.close')}
        />
      }>
      <Card>
        <div className={styles.rows}>
          <SettingRow
            label={t('settings.textSize.label')}
            description={t('settings.textSize.description')}>
            <div className={styles.control}>
              <Slider
                label={t('settings.textSize.label')}
                hideLabel
                value={textSize}
                min={TEXT_SIZE.min}
                max={TEXT_SIZE.max}
                step={TEXT_SIZE.step}
                valueText={t('settings.textSize.value', { percent: textSize })}
                onChange={setTextSize}
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              disabled={textSize === TEXT_SIZE.default}
              onClick={resetTextSize}>
              {t('settings.textSize.reset')}
            </Button>
          </SettingRow>
          <PickRow
            label={t('settings.clock.label')}
            description={t('settings.clock.description')}
            value={clockFormat}
            options={clockChoices(t)}
            onPick={handleClock}
          />
        </div>
      </Card>
    </Section>
  )
}
