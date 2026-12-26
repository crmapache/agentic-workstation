import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { TIME_ZONES_MAX } from '@shared/calendar-settings'

import { Button } from '@agentic-workstation/ui/Button'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import type { TimeZonesCardProps } from '../SettingsDialog.types'
import { TimeZoneMenu } from './TimeZoneMenu'

/** Кнопка «Add» и выбор поясов под ней: отмечают сколько нужно разом, меню не закрывается. */
export const TimeZonePicker = ({ zones, onChange }: TimeZonesCardProps) => {
  const { t } = useTranslation()
  const popover = usePopover()

  const handlePick = (zone: string) =>
    onChange(zones.includes(zone) ? zones.filter((one) => one !== zone) : [...zones, zone])

  return (
    <>
      <Button {...popover.triggerProps} size="sm" icon={Plus}>
        {t('settings.calendar.add')}
      </Button>
      <Popover {...popover.popoverProps} placement="anchorEnd">
        {popover.isOpen && (
          <TimeZoneMenu
            selected={zones}
            multiple
            isFull={zones.length >= TIME_ZONES_MAX}
            onPick={handlePick}
          />
        )}
      </Popover>
    </>
  )
}
