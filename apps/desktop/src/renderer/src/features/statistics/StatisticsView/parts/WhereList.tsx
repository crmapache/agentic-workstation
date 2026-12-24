import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { MINUTE_MS } from '@shared/time-units'

import { Avatar } from '@agentic-workstation/ui/Avatar'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ShareBar } from '@agentic-workstation/ui/ShareBar'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../StatisticsView.module.scss'
import type { WhereListProps } from '../StatisticsView.types'
import { formatCount, formatDuration } from '../../statistics-format.utils'
import { YOU_TONE } from '../../statistics.constants'

/**
 * Проекты человека строками: значок и имя, полоса от самого большого, время и сообщения. Колонки
 * общие на весь список - числа стоят друг под другом и сравниваются взглядом сверху вниз.
 */
export const WhereList = ({ rows }: WhereListProps) => {
  const { t } = useTranslation()
  const total = Math.max(0, ...rows.map((row) => row.weight))

  return (
    <ul className={styles.where}>
      {rows.map((row) => {
        const name = row.owner?.name ?? t('statistics.tokens.otherFolders')
        const time = formatDuration(row.presenceMinutes * MINUTE_MS)
        const messages = t('statistics.where.messages', {
          count: row.prompts,
          value: formatCount(row.prompts),
        })

        return (
          <li key={row.key} className={styles.whereRow}>
            <span className={styles.whereProject}>
              {row.owner && <Avatar {...row.owner.avatar} size="xs" />}
              <Tooltip label={row.path ?? name} disabled={row.path === undefined}>
                <span
                  className={clsx(styles.whereName, row.current && styles.current)}
                  data-case={letterCase(name)}>
                  {name}
                </span>
              </Tooltip>
            </span>
            <div className={styles.whereBar}>
              <ShareBar
                label={`${name}: ${time}, ${messages}`}
                total={total}
                segments={[{ key: 'you', label: name, value: row.weight, tone: YOU_TONE }]}
              />
            </div>
            <span className={styles.whereValue}>{time}</span>
            <span className={styles.whereValue}>{messages}</span>
          </li>
        )
      })}
    </ul>
  )
}
