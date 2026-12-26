import { useTranslation } from 'react-i18next'

import { SearchMenu } from '@agentic-workstation/ui/SearchMenu'

import type { CalendarZoneMenuProps } from '../SourceModal.types'
import { useZoneChoices } from '../../../../lib/zone-choices.hooks'

/** Пояса календаря с поиском, первым - «как показывает календарь». Ставится при открытии поля. */
export const CalendarZoneMenu = ({ value, onPick }: CalendarZoneMenuProps) => {
  const { t } = useTranslation()
  const { query, setQuery, options } = useZoneChoices({
    value: '',
    label: t('calendar.form.zoneAuto'),
    description: t('calendar.form.zoneNote'),
  })

  return (
    <SearchMenu
      label={t('calendar.form.zone')}
      searchLabel={t('settings.calendar.searchZone')}
      query={query}
      onQuery={setQuery}
      options={options}
      selected={[value]}
      emptyLabel={t('settings.calendar.noZone')}
      onPick={onPick}
    />
  )
}
