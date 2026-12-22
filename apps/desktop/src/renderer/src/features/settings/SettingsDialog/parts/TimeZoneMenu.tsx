import { useState } from 'react'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { TIME_ZONES_MAX } from '@shared/calendar-settings'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../SettingsDialog.module.scss'
import type { TimeZonesCardProps } from '../SettingsDialog.types'
import { findTimeZones, timeZoneOptions } from '../../time-zone-options.utils'
import { gmtLabel } from '../../../../lib/time-zones.utils'

/**
 * Меню выбора поясов: поиск сверху, под ним пояса с отметками. Монтируется при открытии - тогда же
 * собирается список всех поясов мира. Рост у меню один при любом числе найденных: иначе панель,
 * открытая вверх, прыгала бы вместе с полем поиска на каждой букве.
 */
export const TimeZoneMenu = ({ zones, onChange }: TimeZonesCardProps) => {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [now] = useState(() => Date.now())
  const found = findTimeZones(timeZoneOptions(), query)
  const isFull = zones.length >= TIME_ZONES_MAX

  const handleToggle = (zone: string) =>
    onChange(zones.includes(zone) ? zones.filter((one) => one !== zone) : [...zones, zone])

  return (
    <div className={styles.zoneMenu}>
      <Menu
        label={t('settings.calendar.addZone')}
        autoFocus
        header={
          <TextField
            label={t('settings.calendar.searchZone')}
            hideLabel
            icon={Search}
            placeholder={t('settings.calendar.searchZone')}
            value={query}
            data-autofocus
            onChange={setQuery}
          />
        }>
        {found.map(({ timeZone, city, country }) => (
          <MenuItem
            key={timeZone}
            label={city}
            description={[country, gmtLabel(now, timeZone)].filter(Boolean).join(' · ')}
            selection="multiple"
            checked={zones.includes(timeZone)}
            disabled={isFull && !zones.includes(timeZone)}
            onSelect={() => handleToggle(timeZone)}
          />
        ))}
        {found.length === 0 && (
          <MenuItem label={t('settings.calendar.noZone')} disabled onSelect={() => undefined} />
        )}
      </Menu>
    </div>
  )
}
