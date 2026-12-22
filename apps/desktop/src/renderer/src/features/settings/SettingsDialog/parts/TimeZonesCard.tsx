import { useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../SettingsDialog.module.scss'
import type { TimeZonesCardProps } from '../SettingsDialog.types'
import { gmtLabel, zoneCity, sortedZones } from '../../../../lib/time-zones.utils'
import { SettingRow } from './SettingRow'
import { TimeZonePicker } from './TimeZonePicker'

/**
 * Пояса панели Time zones календаря (ADR 0270): список с запада на восток, как в самой панели, и
 * выбор с поиском в шапке карточки. Пояс этого компьютера в панели стоит и без записи сюда.
 */
export const TimeZonesCard = ({ zones, onChange }: TimeZonesCardProps) => {
  const { t } = useTranslation()
  // Смещение меняется дважды в год: хватает времени, когда раздел открыли.
  const [now] = useState(() => Date.now())

  return (
    <Card
      title={t('settings.calendar.zonesTitle')}
      description={t('settings.calendar.zonesNote')}
      actions={<TimeZonePicker zones={zones} onChange={onChange} />}>
      {zones.length === 0 ? (
        <span className={styles.rowDescription}>{t('settings.calendar.noZones')}</span>
      ) : (
        <div className={styles.rows}>
          {sortedZones(zones, now).map((zone) => (
            <SettingRow key={zone} label={zoneCity(zone)} description={gmtLabel(now, zone)}>
              <IconButton
                icon={X}
                size="sm"
                label={t('settings.calendar.removeZone', { city: zoneCity(zone) })}
                onClick={() => onChange(zones.filter((one) => one !== zone))}
              />
            </SettingRow>
          ))}
        </div>
      )}
    </Card>
  )
}
