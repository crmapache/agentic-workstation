import clsx from 'clsx'
import { MapPin, UserRound, CircleCheck, CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  CalendarWire,
  CalendarMeetingWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import styles from '../EventScreen.module.scss'
import { openLink } from '../../../../lib/links'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/**
 * Факты встречи строками: из каких календарей (точки цветов), мой ответ, где (с картой - строка
 * нажимается) и кто организует.
 */
export const EventFacts = ({
  data,
  meeting,
}: {
  data: CalendarWire
  meeting: CalendarMeetingWire
}) => {
  const { t } = useTranslation()
  const { location, locationUrl, organizer } = meeting

  return (
    <ListGroup label={t('calendar.facts')}>
      <ListRow
        title={
          <span className={styles.sources}>
            {meeting.sourceIds.map((id) => {
              const source = data.sources.find((one) => one.id === id)

              return (
                <span key={id} className={styles.source}>
                  <span className={clsx(styles.dot, styles[`tone${source?.color ?? 0}`])} />
                  {source?.name ?? t('calendar.unknownCalendar')}
                </span>
              )
            })}
          </span>
        }
        description={t('calendar.calendars', { count: meeting.sourceIds.length })}
        leading={<CalendarDays className={styles.factIcon} aria-hidden />}
      />
      <ListRow
        title={t(`calendar.response.${meeting.response}`, { defaultValue: meeting.response })}
        description={t('calendar.myAnswer')}
        leading={<CircleCheck className={styles.factIcon} aria-hidden />}
      />
      {location && (
        <ListRow
          title={location}
          description={t('calendar.where')}
          leading={<MapPin className={styles.factIcon} aria-hidden />}
          onClick={locationUrl ? () => openLink(locationUrl) : undefined}
        />
      )}
      {organizer && (
        <ListRow
          title={organizer.name}
          description={
            organizer.email && organizer.email !== organizer.name
              ? `${t('calendar.organizer')} · ${organizer.email}`
              : t('calendar.organizer')
          }
          leading={<UserRound className={styles.factIcon} aria-hidden />}
        />
      )}
    </ListGroup>
  )
}
