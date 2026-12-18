import { useState } from 'react'
import { Link2, UsersRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { CalendarMeetingWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../EventScreen.module.scss'
import { GUESTS_SHOWN } from '../../calendar.constants'
import { openLink } from '../../../../lib/links'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/**
 * Гости встречи (первые несколько и «показать всех») и её ссылки - повестка, документ, запись;
 * ссылка открывается браузером телефона.
 */
export const EventPeople = ({ meeting }: { meeting: CalendarMeetingWire }) => {
  const { t } = useTranslation()
  const [isAll, setIsAll] = useState(false)
  const { attendees, links } = meeting
  const shown = isAll ? attendees : attendees.slice(0, GUESTS_SHOWN)

  return (
    <>
      {attendees.length > 0 && (
        <Section size="sm" title={t('calendar.guests')} count={attendees.length}>
          <ListGroup label={t('calendar.guests')}>
            {shown.map((person, index) => (
              <ListRow
                // Номер - место в списке: имена двух гостей могут совпасть.
                key={index}
                title={person.name}
                description={
                  person.email && person.email !== person.name ? person.email : undefined
                }
                leading={<UsersRound className={styles.factIcon} aria-hidden />}
              />
            ))}
            {shown.length < attendees.length && (
              <ListRow
                title={t('calendar.showAll', { count: attendees.length })}
                muted
                onClick={() => setIsAll(true)}
              />
            )}
          </ListGroup>
        </Section>
      )}
      {links.length > 0 && (
        <Section size="sm" title={t('calendar.links')} count={links.length}>
          <ListGroup label={t('calendar.links')}>
            {links.map((link) => (
              <ListRow
                key={link.url}
                title={link.label}
                leading={<Link2 className={styles.factIcon} aria-hidden />}
                onClick={() => openLink(link.url)}
              />
            ))}
          </ListGroup>
        </Section>
      )}
    </>
  )
}
