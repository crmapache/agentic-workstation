import { useState } from 'react'

import { Card } from '@agentic-workstation/ui/Card'

import { useQueueFoldStore } from '../queue-fold.store'
import { queueRest } from '../scenarios-queue-hours.utils'
import { goOnOf, queueStatus, runningItemOf } from '../scenarios-queues.utils'
import { NO_RUNS } from './QueueCard.constants'
import styles from './QueueCard.module.scss'
import type { QueueCardProps } from './QueueCard.types'
import { QueueAdd } from './parts/QueueAdd'
import { QueueHeader } from './parts/QueueHeader'
import { QueueHold } from './parts/QueueHold'
import { QueueItems } from './parts/QueueItems'
import { QueueRest } from './parts/QueueRest'
import { QueueTurn } from './parts/QueueTurn'

/**
 * Очередь сценариев (ADR 0231): шапка - имя, где работает, что делает и ход всей очереди; ниже
 * дорога строк сверху вниз - кружок на рельсе, имя, состояние и цифры прогона. Строка, на
 * которой очередь стоит (идёт, встала или пойдёт с неё дальше), раскрыта: где она, почему встала
 * и её кнопки внизу справа. Очередь сворачивается до шапки, и это помнится. Сверху остаются
 * плашки всей очереди: остановка, после которой идти некуда, сон вне рабочих часов и ожидание
 * папки проекта (ADR 0128); внизу - добавить. Ждущий человека прогон красит карточку акцентом.
 */
export const QueueCard = ({ queue, live, wait = null, runs = NO_RUNS }: QueueCardProps) => {
  const [isRenaming, setIsRenaming] = useState(false)
  const isFolded = useQueueFoldStore((state) => state.folded[queue.id] === true)
  const toggle = useQueueFoldStore((state) => state.toggle)
  const status = queueStatus(queue, live, wait !== null)
  const isGoing = runningItemOf(queue) !== null
  const goOn = goOnOf(queue)
  // Закрытая очередь на виду только ради своего worktree: запускать в неё больше нечего.
  const isClosed = queue.closedAt > 0
  const rest = queueRest(queue)

  const handleToggle = () => toggle(queue.id)

  return (
    <Card tone={status.kind === 'asking' ? 'accent' : 'neutral'}>
      <div className={styles.lane}>
        <QueueHeader
          queue={queue}
          live={live}
          runs={runs}
          // Что делает идущая очередь, говорит её раскрытая строка; свёрнутой - шапка.
          status={isGoing && !isFolded ? null : status}
          isFolded={isFolded}
          isRenaming={isRenaming}
          onRenaming={setIsRenaming}
          onToggle={handleToggle}
        />
        {!isFolded && (
          <>
            {/* Почему встала - на строке, с которой она пойдёт дальше; здесь - только когда
                идти ей некуда (ждущих нет) и остаётся убрать полосу. */}
            {queue.hold && !goOn && <QueueHold queue={queue} hold={queue.hold} />}
            {rest && <QueueRest queueId={queue.id} why={rest} />}
            {wait && <QueueTurn queue={queue} wait={wait} />}
            <QueueItems queue={queue} live={live} runs={runs} goOn={goOn} />
            {!isClosed && <QueueAdd queueId={queue.id} />}
          </>
        )}
      </div>
    </Card>
  )
}
