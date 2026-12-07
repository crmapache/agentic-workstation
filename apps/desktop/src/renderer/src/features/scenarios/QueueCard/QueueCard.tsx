import { useState } from 'react'

import { Card } from '@agentic-workstation/ui/Card'

import { queueRest } from '../scenarios-queue-hours.utils'
import { queueStatus, runningItemOf } from '../scenarios-queues.utils'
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
 * Очередь сценариев полосой: имя, где работает, что делает (пока элемент идёт, это говорит метка
 * его строки - второй такой же в шапке нет); элементы по порядку, идущий - прямо в своей строке
 * с дорогой карточек, цифрами, паузой и остановкой; почему встала (пускает её Continue на строке,
 * с которой она пойдёт дальше), почему спит вне рабочих часов и когда пойдёт сама, кого ждёт в
 * папке проекта (ADR 0128); внизу - добавить.
 * Ждущий человека прогон красит карточку акцентом: это единственное, что ждёт ответа.
 */
export const QueueCard = ({ queue, live, wait = null, runs = NO_RUNS }: QueueCardProps) => {
  const [isRenaming, setIsRenaming] = useState(false)
  const status = queueStatus(queue, live, wait !== null)
  const isGoing = runningItemOf(queue) !== null
  // Закрытая очередь на виду только ради своего worktree: запускать в неё больше нечего.
  const isClosed = queue.closedAt > 0
  const rest = queueRest(queue)

  return (
    <Card tone={status.kind === 'asking' ? 'accent' : 'neutral'}>
      <div className={styles.lane}>
        <QueueHeader
          queue={queue}
          status={isGoing ? null : status}
          isRenaming={isRenaming}
          onRenaming={setIsRenaming}
        />
        {queue.hold && <QueueHold queue={queue} hold={queue.hold} />}
        {rest && <QueueRest queueId={queue.id} why={rest} />}
        {wait && <QueueTurn queue={queue} wait={wait} />}
        <QueueItems queue={queue} live={live} runs={runs} />
        {!isClosed && <QueueAdd queueId={queue.id} />}
      </div>
    </Card>
  )
}
