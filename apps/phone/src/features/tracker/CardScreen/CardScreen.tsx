import clsx from 'clsx'
import { FileX } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { Section } from '@agentic-workstation/ui/Section'

import type { RouteOf } from '../../../lib/route.types'
import { CommandError } from '../../../state/command-error'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Markdown } from '../../../shell/Markdown/Markdown'
import { Screen } from '../../../shell/Screen/Screen'
import { TaskMark } from '../../../shell/TaskRow/parts/TaskMark'
import { TaskMeta } from '../../../shell/TaskRow/parts/TaskMeta'
import { useCardScreen } from './CardScreen.hooks'
import styles from './CardScreen.module.scss'
import { CardActions } from './parts/CardActions'
import { CardComments } from './parts/CardComments'
import { CardFacts } from './parts/CardFacts'
import { CardRefs } from './parts/CardRefs'
import { CommentForm } from './parts/CommentForm'

/**
 * Карточка трекера целиком (ADR 0232): состояние, номер и заголовок, метки, где лежит, повтор и
 * сценарий, кого ждёт и кого держит, описание разметкой и лог комментариев (ADR 0236). У IDE, что
 * принимает правку с телефона (ADR 0259), - сделано, правка, перенос, очередь и запись в лог.
 */
export const CardScreen = ({ route }: { route: RouteOf<'card'> }) => {
  const { t } = useTranslation()
  const { card: query, providers, today, editable, handleOpen } = useCardScreen(route)
  const card = query.data
  const gone = query.error instanceof CommandError && query.error.code === 'notFound'

  return (
    <Screen
      title={card?.number != null ? `#${card.number}` : t('tracker.card')}
      subtitle={card ? `${card.place.project} · ${card.place.flow}` : undefined}
      agentId={route.agentId}
      footer={
        card &&
        editable && (
          <CardActions agentId={route.agentId} projectKey={route.projectKey} card={card} />
        )
      }>
      {!card && !query.isError && <LinkWait agentId={route.agentId} label={t('tracker.loading')} />}
      {gone && !card && <EmptyState icon={FileX} title={t('tracker.cardGone')} />}
      {query.isError && !gone && !card && (
        <LoadFailed error={query.error} onRetry={() => void query.refetch()} />
      )}
      {card && (
        <>
          <div className={styles.head}>
            <div className={styles.titleRow}>
              <span className={styles.mark}>
                <TaskMark task={card} />
              </span>
              <h2 className={clsx(styles.title, card.done && styles.done)}>
                {card.title || t('tracker.noTitle')}
              </h2>
            </div>
            {card.subtitle && <p className={styles.subtitle}>{card.subtitle}</p>}
            <div className={styles.meta}>
              {card.done && (
                <Badge tone="success" variant="status">
                  {t('tracker.done')}
                </Badge>
              )}
              <TaskMeta task={card} today={today} clock={card.clock} text="" />
            </div>
          </div>
          <CardFacts card={card} />
          <CardRefs
            title={t('tracker.waitsTitle')}
            count={t('tracker.doneOf', {
              done: card.blockers.filter((one) => one.done).length,
              total: card.blockers.length,
            })}
            refs={card.blockers}
            onOpen={handleOpen}
          />
          <CardRefs
            title={t('tracker.unblocksTitle')}
            count={String(card.unblocks.length)}
            refs={card.unblocks}
            onOpen={handleOpen}
          />
          {card.description && (
            <Section size="sm" title={t('tracker.description')}>
              <div className={styles.description}>
                <Markdown text={card.description} />
              </div>
            </Section>
          )}
          <CardComments card={card} providers={providers} today={today} />
          {editable && (
            <CommentForm agentId={route.agentId} projectKey={route.projectKey} cardId={card.id} />
          )}
        </>
      )}
    </Screen>
  )
}
