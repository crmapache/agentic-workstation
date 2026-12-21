import clsx from 'clsx'
import { CalendarX2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { NEW_SOURCE } from '../../../lib/planning-routes'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useCalendarSources } from '../../../state/planning-edit.queries'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { ListGroup } from '../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../shell/ListRow/ListRow'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import styles from './SourcesScreen.module.scss'
import { sourceLineOf } from './SourcesScreen.utils'

/**
 * Календари машины (ADR 0259): каждый источник строкой - цвет, вид и как читается; нажатие - его
 * форма (видимость, синк, удаление, поля). Новый - кнопкой внизу. Тот же список, что панель
 * источников окна.
 */
export const SourcesScreen = ({ route }: { route: RouteOf<'calendarSources'> }) => {
  const { t } = useTranslation()
  const { agentId } = route
  const navigate = useRouter((state) => state.navigate)
  const query = useCalendarSources(agentId)
  const data = query.data

  const open = (sourceId: string) => navigate({ name: 'calendarSource', agentId, sourceId })

  return (
    <Screen
      title={t('calendarSources.title')}
      agentId={agentId}
      footer={
        <Button size="touch" variant="primary" onClick={() => open(NEW_SOURCE)}>
          {t('calendarSources.add')}
        </Button>
      }>
      {!data && !query.isError && <LinkWait agentId={agentId} label={t('calendar.loading')} />}
      {query.isError && !data && (
        <LoadFailed error={query.error} onRetry={() => void query.refetch()} />
      )}
      {data?.sources.length === 0 && (
        <EmptyState icon={CalendarX2} title={t('calendarSources.empty')} />
      )}
      {data && data.sources.length > 0 && (
        <ListGroup label={t('calendarSources.title')}>
          {data.sources.map((source) => (
            <ListRow
              key={source.id}
              title={source.name}
              description={sourceLineOf(t, source)}
              muted={!source.visible}
              markFirstLine
              leading={
                <span className={styles.mark}>
                  <span className={clsx(styles.dot, styles[`tone${source.color}`])} />
                </span>
              }
              onClick={() => open(source.id)}
            />
          ))}
        </ListGroup>
      )}
    </Screen>
  )
}
