import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'
import { SelectField } from '@agentic-workstation/ui/SelectField'

import { CARD_STATUSES } from '../CardModal.constants'
import type { CardStatus, StatusFieldProps } from '../CardModal.types'
import { statusOf } from '../CardModal.utils'

/**
 * Статус карточки (ADR 0158): не начата, в работе или сделана - одно поле вместо двух отметок,
 * которые друг друга исключают. У повторяющейся «сделано» - только этот круг: срок уйдёт вперёд.
 */
export const StatusField = ({ form }: StatusFieldProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const current = statusOf(form)
  const labelOf = (status: CardStatus) =>
    status === 'done' && form.repeat
      ? t('tracker.cardModal.doneRepeat')
      : t(`tracker.cardModal.status.${status}`)

  const handlePick = (status: CardStatus) => {
    popover.close()
    form.set('doing', status === 'doing')
    form.set('done', status === 'done')
  }

  return (
    <div>
      <SelectField
        {...popover.triggerProps}
        label={t('tracker.cardModal.status.label')}
        value={labelOf(current)}
      />
      <Popover {...popover.popoverProps} width="field">
        {popover.isOpen && (
          <Menu label={t('tracker.cardModal.status.label')} autoFocus>
            {CARD_STATUSES.map((status) => (
              <MenuItem
                key={status}
                label={labelOf(status)}
                selection="single"
                checked={current === status}
                onSelect={() => handlePick(status)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </div>
  )
}
