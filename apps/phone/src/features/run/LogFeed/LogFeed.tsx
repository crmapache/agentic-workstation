import { ScrollText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { failureText } from '../../../state/commands.utils'
import { Feed } from '../../conversation/Feed/Feed'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import type { LogPages, LogFeedState } from './LogFeed.hooks'
import styles from './LogFeed.module.scss'

/**
 * Журнал - разговор той же лентой, что разговор, только для чтения: без действий и без крупных
 * фото. Тело экрана журнала шага сценария и журнала прогона задания (ADR 0259).
 */
export const LogFeed = ({
  agentId,
  log,
  feed,
  loadingLabel,
  emptyLabel,
}: {
  agentId: string
  log: LogPages
  feed: LogFeedState
  loadingLabel: string
  emptyLabel: string
}) => {
  const { t } = useTranslation()
  const { view } = feed

  return (
    <>
      {log.isPending && <LinkWait agentId={agentId} label={loadingLabel} />}
      {log.isError && (
        <div className={styles.failed}>
          <p className={styles.error}>{failureText(t, log.error)}</p>
          <Button size="touch" onClick={() => void log.refetch()}>
            {t('history.retry')}
          </Button>
        </div>
      )}
      {view && !feed.found && <EmptyState icon={ScrollText} title={emptyLabel} />}
      {view && feed.found && (
        <Feed
          agentId={agentId}
          view={view}
          working={null}
          loadingEarlier={log.isFetchingPreviousPage}
          photos={false}
          onLoadEarlier={feed.handleLoadEarlier}
        />
      )}
    </>
  )
}
