import { useTranslation } from 'react-i18next'

import { SearchMenu } from '@agentic-workstation/ui/SearchMenu'

import type { TimeZoneMenuProps } from '../SettingsDialog.types'
import { useZoneChoices } from '../../../../lib/zone-choices.hooks'

/**
 * Меню выбора пояса с поиском по названию, сокращению, городу и стране. Ставится при открытии: тогда же
 * собирается список всех поясов мира. isFull - отметить ещё один нельзя, снять отметку можно.
 */
export const TimeZoneMenu = ({
  selected,
  first,
  multiple = false,
  isFull = false,
  onPick,
}: TimeZoneMenuProps) => {
  const { t } = useTranslation()
  const { query, setQuery, options } = useZoneChoices(first)

  return (
    <SearchMenu
      label={t('settings.calendar.addZone')}
      searchLabel={t('settings.calendar.searchZone')}
      query={query}
      onQuery={setQuery}
      options={options.map((option) => ({
        ...option,
        disabled: isFull && !selected.includes(option.value),
      }))}
      selected={selected}
      multiple={multiple}
      emptyLabel={t('settings.calendar.noZone')}
      onPick={onPick}
    />
  )
}
