import { useTranslation } from 'react-i18next'

import { Section } from '@agentic-workstation/ui/Section'

import type { CardPriority } from '../CardEditScreen.types'
import { PRIORITIES } from '../CardEditScreen.utils'
import { OptionList } from '../../../../shell/OptionList/OptionList'

/** Приоритет строками под палец, как в Todoist: P1 - самый срочный, P4 - без приоритета. */
export const PriorityField = ({
  value,
  disabled,
  onChange,
}: {
  value: CardPriority
  disabled: boolean
  onChange: (priority: CardPriority) => void
}) => {
  const { t } = useTranslation()

  return (
    <Section size="sm" title={t('cardEdit.priority')}>
      <OptionList
        label={t('cardEdit.priority')}
        disabled={disabled}
        options={PRIORITIES.map((priority) => ({
          value: String(priority),
          label: t(`cardEdit.priorities.${priority}`),
        }))}
        isSelected={(option) => option === String(value)}
        onSelect={(option) => onChange(Number(option) as CardPriority)}
      />
    </Section>
  )
}
