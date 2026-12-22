import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import type { TimeZonesCardProps } from '../SettingsDialog.types'
import { TimeZoneMenu } from './TimeZoneMenu'

/** Кнопка «Add» и выбор поясов под ней: отмечают сколько нужно разом, меню не закрывается. */
export const TimeZonePicker = ({ zones, onChange }: TimeZonesCardProps) => {
  const { t } = useTranslation()
  const popover = usePopover()

  return (
    <>
      <Button {...popover.triggerProps} size="sm" icon={Plus}>
        {t('settings.calendar.add')}
      </Button>
      <Popover {...popover.popoverProps} placement="anchorEnd">
        {popover.isOpen && <TimeZoneMenu zones={zones} onChange={onChange} />}
      </Popover>
    </>
  )
}
