import { useTranslation } from 'react-i18next'

import { MenuItem } from '@amazing-ide/ui/MenuItem'

import type { PickerOption, ChoicePickerProps } from '../ScenarioEditor.types'
import { OptionPicker } from '../../ComposerStatus/parts/OptionPicker'

/**
 * Один выбор из нескольких - той же кнопкой и тем же меню, что MODEL и EFFORT под полем
 * ввода (Picker в ACC). Значение, которого нет среди вариантов (сценарий старше меню, другой
 * аккаунт), остаётся своим пунктом: открыть форму не должно молча менять сценарий.
 */
export const ChoicePicker = ({
  caption,
  menuLabel,
  value,
  options,
  tone,
  onPick,
}: ChoicePickerProps) => {
  const { t } = useTranslation()
  const chosen = options.find((option) => option.id === value)
  const shown: PickerOption = chosen ?? { id: value, label: value }
  const all = chosen ? options : [...options, shown]

  return (
    <OptionPicker
      caption={caption}
      label={shown.label}
      tone={tone}
      hint={t('claudeCode.scenarios.editor.pickerHint', { caption, value: shown.label })}
      menuLabel={menuLabel}>
      {all.map((option) => (
        <MenuItem
          key={option.id}
          icon={option.icon}
          label={option.label}
          description={option.description}
          current={option.id === value}
          onSelect={() => onPick(option.id)}
        />
      ))}
    </OptionPicker>
  )
}
