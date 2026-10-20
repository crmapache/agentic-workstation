import { useTranslation } from 'react-i18next'

import { MenuItem } from '@amazing-ide/ui/MenuItem'
import { MenuSection } from '@amazing-ide/ui/MenuSection'

import type { ModelChoiceProps } from '../ScenarioEditor.types'
import { usePanelPrefs, useModelCatalog } from '../../claude.queries'
import type { PickableModel } from '../../models.types'
import { modelLabel, pickableModels } from '../../models.utils'
import { MAIN_MODELS } from '../../ComposerStatus/ComposerStatus.constants'
import { OptionPicker } from '../../ComposerStatus/parts/OptionPicker'

/**
 * MODEL головы или карточки - тот же список, что меню под полем ввода (pickableModels):
 * каталог аккаунта, старые версии в свёрнутой группе, свои модели следом. Свободного поля нет -
 * имя, которого через полгода не станет, было бы сценарием, который не стартует. Имя из файла,
 * которого нет в списке, остаётся своим пунктом.
 */
export const ModelChoice = ({ value, fallback, onPick }: ModelChoiceProps) => {
  const { t } = useTranslation()
  const prefs = usePanelPrefs()
  const models = pickableModels(useModelCatalog(), prefs.customModels)
  const main = models.filter((model) => !model.custom)
  const isStray = value !== '' && !models.some((model) => model.value === value)
  const caption = t('claudeCode.status.modelCaption')
  const label = value ? modelLabel(value, models) : fallback.label
  const toItem = (model: PickableModel) => (
    <MenuItem
      key={model.value}
      label={model.displayName}
      description={
        model.custom ? t('claudeCode.customModels.menuCustom') : model.description || undefined
      }
      current={model.value === value}
      onSelect={() => onPick(model.value)}
    />
  )

  return (
    <OptionPicker
      caption={caption}
      label={label}
      hint={t('claudeCode.scenarios.editor.pickerHint', { caption, value: label })}
      menuLabel={t('claudeCode.model.menu')}>
      <MenuItem
        label={fallback.label}
        description={fallback.description}
        current={value === ''}
        onSelect={() => onPick('')}
      />
      {main.slice(0, MAIN_MODELS - 1).map(toItem)}
      {main.length >= MAIN_MODELS && (
        <MenuSection title={t('claudeCode.model.other')} collapsible defaultCollapsed>
          {main.slice(MAIN_MODELS - 1).map(toItem)}
        </MenuSection>
      )}
      {models.filter((model) => model.custom).map(toItem)}
      {isStray && <MenuItem label={value} current onSelect={() => onPick(value)} />}
    </OptionPicker>
  )
}
