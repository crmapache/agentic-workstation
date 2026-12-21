import { useState } from 'react'
import { ListX, Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import type { RouteOf } from '../../../lib/route.types'
import { useDesk } from '../../../state/desk.queries'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { Screen } from '../../../shell/Screen/Screen'
import { TextDialog } from '../../../shell/TextDialog/TextDialog'
import { useQueueScreen } from './QueueScreen.hooks'
import { CurrentRun } from './parts/CurrentRun'
import { QueueClose } from './parts/QueueClose'
import { QueueHold } from './parts/QueueHold'
import { QueueItems } from './parts/QueueItems'
import { QueueRest } from './parts/QueueRest'
import { QueueTurn } from './parts/QueueTurn'

/**
 * Очередь сценариев: идущий прогон (пауза, продолжить, стоп, остановиться после него), элементы
 * по порядку, ждущие - переставить, убрать, остановиться после них; спит ли она вне рабочих часов
 * и ждёт ли своей очереди к папке проекта.
 * Закрыть очередь и отметить вставший элемент сделанным - у IDE, которая это принимает (ADR 0259);
 * удалить worktree и поменять рабочие часы - за компьютером.
 */
export const QueueScreen = ({ route }: { route: RouteOf<'queue'> }) => {
  const { t } = useTranslation()
  const screen = useQueueScreen(route)
  const { message, queue, run } = screen
  const [isRenaming, setIsRenaming] = useState(false)
  // IDE постарше закрытия и отметки не знает: их кнопок у неё нет (ADR 0259).
  const desk = useDesk(route.agentId) !== null

  if (!message || !queue) {
    return (
      <Screen title={t('queue.title')} agentId={route.agentId}>
        {message ? (
          <EmptyState icon={ListX} title={t('queue.gone')} />
        ) : (
          <LinkWait agentId={route.agentId} label={t('project.loadingQueues')} />
        )}
      </Screen>
    )
  }

  const where =
    queue.workdir.kind === 'worktree' ? queue.workdir.gitBranch : t('queue.projectFolder')

  return (
    <Screen
      title={queue.name}
      subtitle={where}
      agentId={route.agentId}

      actions={
        <>
          <IconButton
            icon={Pencil}
            size="touch"
            label={t('queue.rename')}
            onClick={() => setIsRenaming(true)}
          />
          {desk && queue.closedAt === 0 && <QueueClose queue={queue} screen={screen} />}
        </>
      }>
      {queue.hold && <QueueHold queue={queue} screen={screen} canMarkDone={desk} />}
      {queue.nap && <QueueRest nap={queue.nap} queue={queue} offset={screen.offset} />}
      {queue.wait && <QueueTurn wait={queue.wait} screen={screen} />}
      {run && <CurrentRun route={route} queue={queue} run={run} screen={screen} />}
      <QueueItems route={route} queue={queue} screen={screen} />
      <TextDialog
        key={isRenaming ? queue.name : 'closed'}
        open={isRenaming}
        title={t('queue.rename')}
        label={t('queue.name')}
        initial={queue.name}
        maxLength={80}
        onSave={(name) => screen.queueAction({ kind: 'rename', name })}
        onClose={() => setIsRenaming(false)}
      />
    </Screen>
  )
}
