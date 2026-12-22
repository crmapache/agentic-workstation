import { Plus, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Section } from '@agentic-workstation/ui/Section'

import { useZoneBoard } from '../TimeZones.hooks'
import styles from '../TimeZones.module.scss'
import type { TimeZonesPanelProps } from '../TimeZones.types'
import { useOpenCalendarSettings } from '../../../../state/calendar-settings-link.context'
import { ZoneRow } from './ZoneRow'

/**
 * Панель поясов: строка на пояс со своим полем времени, «Now» возвращает часы к «сейчас»,
 * шестерёнка ведёт к списку поясов в Settings → Calendar. Поясов ещё нет - под своим стоит
 * приглашение их выбрать.
 */
export const TimeZonesPanel = ({ onClose }: TimeZonesPanelProps) => {
  const { t } = useTranslation()
  const { rows, isEmpty, isNow, pick, reset } = useZoneBoard()
  const openSettings = useOpenCalendarSettings()

  // Сначала закрыть панель: она в верхнем слое и осталась бы над окном настроек.
  const handleSettings = () => {
    onClose()
    openSettings?.()
  }

  return (
    <div className={styles.panel}>
      <Section
        size="sm"
        title={t('calendar.timeZones.title')}
        actions={
          <>
            <Button variant="ghost" size="sm" disabled={isNow} onClick={reset}>
              {t('calendar.timeZones.now')}
            </Button>
            <IconButton
              icon={Settings}
              size="sm"
              label={t('calendar.timeZones.settings')}
              onClick={handleSettings}
            />
          </>
        }>
        <ul className={styles.rows}>
          {rows.map((row) => (
            <ZoneRow key={row.timeZone} row={row} onPick={pick} />
          ))}
        </ul>
        {isEmpty && (
          <Button variant="dashed" icon={Plus} onClick={handleSettings}>
            {t('calendar.timeZones.choose')}
          </Button>
        )}
      </Section>
    </div>
  )
}
