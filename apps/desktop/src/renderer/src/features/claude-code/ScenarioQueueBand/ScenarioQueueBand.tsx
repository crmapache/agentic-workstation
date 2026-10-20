import { CircleAlert, ListOrdered } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ScenarioQueued } from '@shared/claude-scenarios'

import { EmptyState } from '@amazing-ide/ui/EmptyState'

import { queueMarks, queueStanding } from '../scenarios-queue.utils'
import { pastRuns } from '../scenarios-runs.utils'
import { useScenarioActions } from '../scenarios.queries'
import { useScenariosStore } from '../scenarios.store'
import styles from './ScenarioQueueBand.module.scss'
import type { ScenarioQueueBandProps } from './ScenarioQueueBand.types'
import { QueueEntryRow } from './parts/QueueEntryRow'
import { QueueGoing } from './parts/QueueGoing'
import { QueueHeld } from './parts/QueueHeld'

/**
 * Полоса очереди хаба (QueueBand в ACC): сверху - где очередь стоит (встала на провале или ждёт
 * идущий прогон), ниже - записи в том порядке, в каком их возьмут. Одна запись снимается без
 * вопроса, вся очередь - с вопросом. Нечитаемый файл - не пустая очередь, так и сказано.
 */
export const ScenarioQueueBand = ({ project, view, live }: ScenarioQueueBandProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions(project)
  const updateHub = useScenariosStore((store) => store.updateHub)
  const { waiting } = view.queue
  const standing = queueStanding(view.queue, live, pastRuns(view.runs, live))
  const marks = queueMarks(waiting)

  const handleOpenRun = (runId: string) => void actions.openTab(runId)

  const handleGoOn = () => void actions.queue({ kind: 'goOn' })

  const handleClear = () =>
    updateHub(project.rootPath, () => ({
      over: { kind: 'confirm', what: { kind: 'clearQueue' } },
    }))

  const handleMode = (entry: ScenarioQueued) =>
    void actions.queue({ kind: 'mode', entryId: entry.id, afterSuccess: !entry.afterSuccess })

  const handleMove = (entry: ScenarioQueued, by: number) =>
    void actions.queue({ kind: 'move', entryId: entry.id, by })

  const handleRemove = (entry: ScenarioQueued) =>
    void actions.queue({ kind: 'remove', entryId: entry.id })

  if (view.queueUnread)
    return (
      <div className={styles.band}>
        <EmptyState
          icon={CircleAlert}
          title={t('claudeCode.scenarios.queue.unreadTitle')}
          description={t('claudeCode.scenarios.queue.unreadNote')}
        />
      </div>
    )

  return (
    <div className={styles.band}>
      {standing.kind === 'held' && (
        <QueueHeld
          standing={standing}
          canGoOn={waiting.length > 0}
          onOpenRun={handleOpenRun}
          onGoOn={handleGoOn}
          onClear={handleClear}
        />
      )}
      {standing.kind === 'going' && <QueueGoing standing={standing} onOpenRun={handleOpenRun} />}
      {waiting.length === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title={t('claudeCode.scenarios.queue.emptyTitle')}
          description={t('claudeCode.scenarios.queue.emptyNote')}
        />
      ) : (
        <ol aria-label={t('claudeCode.scenarios.queue.list')} className={styles.entries}>
          {waiting.map((entry, index) => (
            <QueueEntryRow
              key={entry.id}
              entry={entry}
              place={index + 1}
              mark={marks[entry.id] ?? ''}
              isFirst={index === 0}
              isLast={index === waiting.length - 1}
              onMode={handleMode}
              onMove={handleMove}
              onRemove={handleRemove}
            />
          ))}
        </ol>
      )}
    </div>
  )
}
