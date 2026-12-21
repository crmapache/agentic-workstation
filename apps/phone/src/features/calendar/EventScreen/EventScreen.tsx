import { Video, CalendarX2, ExternalLink, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { Notice } from '@agentic-workstation/ui/Notice'

import { isLive, statusTagOf } from '../calendar.utils'
import { clockRangeOf } from '../../../lib/clock.utils'
import { openLink } from '../../../lib/links'
import type { RouteOf } from '../../../lib/route.types'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { Screen } from '../../../shell/Screen/Screen'
import { useEventScreen } from './EventScreen.hooks'
import styles from './EventScreen.module.scss'
import { whenOf, startsInOf } from './EventScreen.utils'
import { EventFacts } from './parts/EventFacts'
import { EventPeople } from './parts/EventPeople'

/**
 * Карточка встречи, как у окна IDE: когда, сколько и как, накладки с другими встречами, календари,
 * мой ответ, где, кто, ссылки. Join и «открыть в календаре» - в низу под пальцем: их открывает
 * браузер телефона. Ответить на приглашение отсюда нельзя - только прочитать.
 */
export const EventScreen = ({ route }: { route: RouteOf<'event'> }) => {
  const { t } = useTranslation()
  const { calendar, data, meeting, now, partners, marking, handleMark } = useEventScreen(route)
  const tag = meeting ? statusTagOf(meeting) : null
  const startsIn = meeting ? startsInOf(t, meeting, now) : null

  return (
    <Screen
      title={t(`calendar.formats.${meeting?.format ?? 'unknown'}`, {
        defaultValue: t('calendar.formats.unknown'),
      })}
      agentId={route.agentId}
      footer={
        meeting &&
        (meeting.joinUrl || meeting.link) && (
          <div className={styles.actions}>
            {meeting.link && (
              <Button
                size="touch"
                icon={ExternalLink}
                onClick={() => meeting.link && openLink(meeting.link)}>
                {t('calendar.openInCalendar')}
              </Button>
            )}
            {meeting.joinUrl && (
              <Button
                size="touch"
                variant="primary"
                icon={Video}
                onClick={() => meeting.joinUrl && openLink(meeting.joinUrl)}>
                {t('calendar.join')}
              </Button>
            )}
          </div>
        )
      }>
      {!data && !calendar.isError && (
        <LinkWait agentId={route.agentId} label={t('calendar.loading')} />
      )}
      {(calendar.isError || (data && !meeting)) && (
        <EmptyState icon={CalendarX2} title={t('calendar.gone')} />
      )}
      {data && meeting && (
        <>
          <div className={styles.head}>
            <h2 className={styles.title}>{meeting.title || t('calendar.noTitle')}</h2>
            <p className={styles.when}>{whenOf(t, meeting, data.clock)}</p>
            {(isLive(meeting, now) || startsIn || tag) && (
              <div className={styles.tags}>
                {isLive(meeting, now) && (
                  <Badge tone="accent" variant="status" live>
                    {t('calendar.now')}
                  </Badge>
                )}
                {startsIn && (
                  <Badge tone="accent" variant="status">
                    {startsIn}
                  </Badge>
                )}
                {tag && <Badge variant="status">{t(`calendar.tags.${tag}`)}</Badge>}
              </div>
            )}
          </div>
          {partners.map(({ overlap, other }) => (
            <Notice
              key={overlap.key}
              tone={overlap.seen ? 'neutral' : overlap.soft ? 'warning' : 'danger'}
              icon={TriangleAlert}
              role="none"
              label={t('calendar.overlap')}
              detail={clockRangeOf(overlap.start, overlap.end, data.clock)}
              actions={
                handleMark && (
                  <Button
                    variant="tinted"
                    size="touch"
                    disabled={marking}
                    onClick={() => handleMark(overlap.key, !overlap.seen)}>
                    {t(overlap.seen ? 'calendarSources.markUnseen' : 'calendarSources.markSeen')}
                  </Button>
                )
              }>
              {other.title || t('calendar.noTitle')}
            </Notice>
          ))}
          <EventFacts data={data} meeting={meeting} />
          <EventPeople meeting={meeting} />
        </>
      )}
    </Screen>
  )
}
