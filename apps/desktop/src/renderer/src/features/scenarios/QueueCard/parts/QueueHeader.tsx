import type { MouseEvent } from 'react'
import clsx from 'clsx'

import { isAreaPress } from '@agentic-workstation/ui/Card.utils'

import { useProviderLabel } from '../QueueCard.hooks'
import styles from '../QueueCard.module.scss'
import type { QueueHeaderProps } from '../QueueCard.types'
import { QueueBadges } from './QueueBadges'
import { QueueFold } from './QueueFold'
import { QueueMenu } from './QueueMenu'
import { QueueName } from './QueueName'
import { QueueProgress } from './QueueProgress'

/**
 * Шапка очереди (ADR 0231): стрелка, имя (переименование на месте) и меню первой строкой; где
 * работает и что делает - второй; ход всей очереди - третьей: полоса по сценариям, «12/15 done»,
 * время, токены и деньги всех прогонов. Свёрнутая очередь - одна шапка, и по ней видно всё
 * главное. Сворачивает стрелка и щелчок по шапке мимо имени и кнопок: имя - двойным щелчком
 * переименовать, а два щелчка свернули бы и тут же развернули очередь.
 */
export const QueueHeader = ({
  queue,
  live,
  runs,
  status,
  isFolded,
  isRenaming,
  onRenaming,
  onToggle,
}: QueueHeaderProps) => {
  const provider = useProviderLabel(queue)

  const handleRename = () => onRenaming(true)

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (isAreaPress(event)) onToggle()
  }

  return (
    <div className={styles.header} onClick={handleClick}>
      <div className={styles.titleRow}>
        <div className={styles.titleLead}>
          <QueueFold queue={queue} isFolded={isFolded} onToggle={onToggle} />
          <QueueName queue={queue} isRenaming={isRenaming} onRenaming={onRenaming} />
        </div>
        <QueueMenu queue={queue} onRename={handleRename} />
      </div>
      <div className={clsx(styles.meta, styles.underName)}>
        {provider && <span className={styles.provider}>{provider}</span>}
        <QueueBadges queue={queue} status={status} />
      </div>
      <QueueProgress queue={queue} live={live} runs={runs} />
    </div>
  )
}
