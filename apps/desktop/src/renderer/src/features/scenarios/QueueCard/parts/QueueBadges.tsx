import { Badge } from '@agentic-workstation/ui/Badge'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { WORKDIR_OWN_LINE } from '../QueueCard.constants'
import { useStatusWord, useWorkdirWord } from '../QueueCard.hooks'
import styles from '../QueueCard.module.scss'
import type { QueueBadgesProps } from '../QueueCard.types'
import { useHoursWords } from '../../scenarios-queue-hours.hooks'
import { statusTone } from '../../scenarios-queues.utils'

/**
 * Где очередь работает, в какие часы и что делает - метками. У живого worktree в подсказке путь: по нему
 * его находят в терминале; удалённый остаётся словом - очередь помнит, где работала. Без status
 * - только место: что делает очередь, говорит раскрытая строка её идущего элемента.
 */
export const QueueBadges = ({ queue, status }: QueueBadgesProps) => {
  const statusWord = useStatusWord()
  const workdirWord = useWorkdirWord()
  const hoursWords = useHoursWords()
  const { workdir } = queue
  const word = workdirWord(workdir)
  // Серым всегда: цвет метки значит состояние (ADR 0006), а папка - не состояние. Строчная
  // метка встаёт на свою точку, а не на базовую линию соседей - так её ставит Badge.
  const place = (
    <span
      className={styles.place}
      data-align-ignore={letterCase(word) === 'lower' ? WORKDIR_OWN_LINE : undefined}>
      <Badge>{word}</Badge>
    </span>
  )

  return (
    <span className={styles.badges}>
      {workdir.kind === 'worktree' && !workdir.removed ? (
        <Tooltip label={workdir.projectDir || workdir.path}>{place}</Tooltip>
      ) : (
        place
      )}
      {queue.hours && <Badge>{hoursWords.label(queue.hours)}</Badge>}
      {status && <Badge tone={statusTone(status)}>{statusWord(status)}</Badge>}
    </span>
  )
}
