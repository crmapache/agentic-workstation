import { useMemo, useState } from 'react'

import { useLogScroll } from '../ScenarioStepLog.hooks'
import styles from '../ScenarioStepLog.module.scss'
import type { StepLogFeedProps } from '../ScenarioStepLog.types'
import { buildFeedRows } from '../../feed-rows.utils'
import type { FeedScope } from '../../feed-scope.context'
import { PendingContext, FeedScopeContext } from '../../feed-scope.context'
import { useScenarioActions } from '../../scenarios.queries'
import { EarlierMarker } from '../../Feed/parts/EarlierMarker'
import { FeedRowView } from '../../Feed/parts/FeedRowView'

/**
 * Лента лога шага - теми же строками, что разговор, но только для чтения: ни статуса работы, ни
 * вопроса (PendingContext пуст) - слово «думает» под разговором, кончившимся ночью, читалось
 * бы как идущий. Начало подгружается меткой EARLIER, как в разговоре из истории.
 */
export const StepLogFeed = ({ project, runId, page, feed }: StepLogFeedProps) => {
  const actions = useScenarioActions(project)
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false)
  const rows = useMemo(() => buildFeedRows(feed.items), [feed.items])
  // Поля под этой лентой нет: всё на стороне человека сказал главный поток - и подписано MAIN.
  const scope = useMemo(
    (): FeedScope => ({
      conversationId: page.conversationId,
      projectPath: project.rootPath,
      sender: 'main',
    }),
    [page.conversationId, project.rootPath],
  )
  const { scrollerRef, contentRef, handleScroll, holdPlace } = useLogScroll(feed.items)

  const handleLoadEarlier = async () => {
    holdPlace()
    setIsLoadingEarlier(true)

    try {
      await actions.loadEarlier(runId, page.key, page.conversationId)
    } catch (error) {
      console.warn('[scenarios] ранняя страница лога не пришла:', error)
    } finally {
      setIsLoadingEarlier(false)
    }
  }

  return (
    <FeedScopeContext value={scope}>
      <PendingContext value={null}>
        <div ref={scrollerRef} className={styles.scroller} onScroll={handleScroll}>
          <div ref={contentRef} className={styles.content}>
            {feed.hasEarlier && (
              <EarlierMarker isLoading={isLoadingEarlier} onLoad={handleLoadEarlier} />
            )}
            {rows.map((row) => (
              <div key={row.id} className={styles.row}>
                <FeedRowView row={row} />
              </div>
            ))}
          </div>
        </div>
      </PendingContext>
    </FeedScopeContext>
  )
}
