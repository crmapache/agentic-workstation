import { useTranslation } from 'react-i18next'

import { machineTimeZone } from '@shared/zone-time'

import { DropdownButton } from '@agentic-workstation/ui/DropdownButton'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import type { WorkTimeRowsProps } from '../SettingsDialog.types'
import { zoneCity } from '../../../../lib/time-zones.utils'
import { SettingRow } from './SettingRow'
import { TimeZoneMenu } from './TimeZoneMenu'

/**
 * В каком поясе заданы рабочие часы (ADR 0293): в том, где компьютер, или закреплённом - кто улетел, а
 * работает по-прежнему с домашними.
 */
export const WorkZoneRow = ({ settings, onChange }: WorkTimeRowsProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const { workZone } = settings
  const own = t('settings.calendar.ownZone')

  const handlePick = (zone: string) => {
    popover.close()
    onChange({ workZone: zone || null })
  }

  return (
    <SettingRow
      label={t('settings.calendar.workZone')}
      description={t('settings.calendar.workZoneNote')}>
      <DropdownButton
        {...popover.triggerProps}
        size="sm"
        label={workZone ? zoneCity(workZone) : own}
        menuLabel={t('settings.calendar.workZone')}
      />
      <Popover {...popover.popoverProps} placement="anchorEnd">
        {popover.isOpen && (
          <TimeZoneMenu
            selected={[workZone ?? '']}
            first={{ value: '', label: own, description: zoneCity(machineTimeZone()) }}
            onPick={handlePick}
          />
        )}
      </Popover>
    </SettingRow>
  )
}
