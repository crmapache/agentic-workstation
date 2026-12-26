import { useTranslation } from 'react-i18next'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../WeekGrid.module.scss'
import type { ZoneLabelProps } from '../WeekGrid.types'
import { useMachineTimeZone } from '../../../../lib/machine-zone.hooks'
import { gmtLabel, zoneCity } from '../../../../lib/time-zones.utils'

/**
 * В каком поясе часы сетки - над их колонкой (ADR 0293): после перелёта видно, что календарь уже
 * по-новому. Смещение - на показанные дни, а не на сегодня: за переводом стрелок оно другое.
 */
export const ZoneLabel = ({ at }: ZoneLabelProps) => {
  const { t } = useTranslation()
  const zone = useMachineTimeZone()

  return (
    <div className={styles.zoneLabel}>
      <div>
        <Tooltip label={t('calendar.grid.zone', { city: zoneCity(zone) })}>
          <span className={styles.zoneOffset}>{gmtLabel(at, zone)}</span>
        </Tooltip>
      </div>
    </div>
  )
}
