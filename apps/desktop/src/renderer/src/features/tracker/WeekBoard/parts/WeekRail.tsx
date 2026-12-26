import { clsx } from 'clsx'
import { History, CalendarX } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'

import styles from '../WeekBoard.module.scss'
import type { WeekRailProps } from '../WeekBoard.types'
import { useBoard } from '../../Board/Board.context'

/**
 * Полоса над текущей неделей: слева прошлые недели и сколько в них осталось несделанным - иначе оно
 * пропало бы вместе со спрятанными неделями; справа карточки без срока. На кнопку «No date»
 * карточку бросают - срок снимается.
 */
export const WeekRail = ({
  pastCount,
  isPastOpen,
  onTogglePast,
  left,
  onMoveLeft,
  undated,
  isTrayOpen,
  onToggleTray,
}: WeekRailProps) => {
  const { t } = useTranslation()
  const { overId } = useBoard()

  return (
    <div className={styles.rail}>
      {pastCount > 0 && (
        <Button
          variant={isPastOpen ? 'secondary' : 'ghost'}
          size="sm"
          icon={History}
          aria-expanded={isPastOpen}
          onClick={onTogglePast}>
          {t('tracker.week.past', { count: pastCount })}
        </Button>
      )}
      {left.length > 0 && (
        <span className={styles.left}>
          <Badge variant="soft" tone="danger">
            {t('tracker.week.notDone', { count: left.length })}
          </Badge>
          <Button variant="ghost" size="sm" onClick={onMoveLeft}>
            {t('tracker.week.moveToToday')}
          </Button>
        </span>
      )}
      <span
        className={clsx(styles.undated, overId === undated.id && styles.over)}
        data-group-whole={undated.id}>
        <Button
          variant={isTrayOpen ? 'secondary' : 'ghost'}
          size="sm"
          icon={CalendarX}
          aria-expanded={isTrayOpen}
          onClick={onToggleTray}>
          {undated.tasks.length > 0
            ? t('tracker.week.noDateCount', { count: undated.tasks.length })
            : t('tracker.week.noDate')}
        </Button>
      </span>
    </div>
  )
}
