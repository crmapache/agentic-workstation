import clsx from 'clsx'
import { CircleQuestionMark } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  CalendarWire,
  CalendarMeetingWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import styles from '../CalendarScreen.module.scss'
import { colorOf } from '../CalendarScreen.utils'
import { COMPACT_BLOCK_MINUTES } from '../../calendar.constants'
import type { DayBlock } from '../../calendar.types'
import { isPast, blockStyle, statusTagOf } from '../../calendar.utils'
import { clockOf, clockRangeOf } from '../../../../lib/clock.utils'

/**
 * Встреча на сетке, как в окне IDE: цвет главного календаря, точки остальных (дубль из второго),
 * название и время (у короткой в одну строку - только начало: экран телефона узок для отрезка
 * рядом с названием). Накладка - красной рамкой (мягкая - жёлтой), под вопросом - пунктиром со
 * знаком, отменённая и отклонённая - тише и зачёркнута, прошедшая - прозрачнее.
 */
export const EventBlock = ({
  block,
  data,
  now,
  today,
  onOpen,
}: {
  block: DayBlock
  data: CalendarWire
  now: number
  today: string
  onOpen: (meeting: CalendarMeetingWire) => void
}) => {
  const { t } = useTranslation()
  const { meeting } = block
  const title = meeting.title || t('calendar.noTitle')
  const range = clockRangeOf(meeting.start, meeting.end, data.clock)
  const compact = block.endMinute - block.startMinute < COMPACT_BLOCK_MINUTES
  const tag = statusTagOf(meeting)

  return (
    <button
      type="button"
      role="listitem"
      className={clsx(
        styles.block,
        styles[`tone${colorOf(data, meeting)}`],
        isPast(meeting, now, today) && styles.past,
        block.clashing && (block.soft ? styles.softClash : styles.clash),
        (tag === 'cancelled' || tag === 'declined') && styles.faded,
        tag === 'tentative' && styles.doubtful,
        compact && styles.compact,
      )}
      // eslint-disable-next-line no-restricted-syntax -- место встречи зависит от её времени и соседей
      style={blockStyle(block)}
      aria-label={[
        t(block.clashing ? 'calendar.blockClash' : 'calendar.block', { title, time: range }),
        tag ? t(`calendar.tags.${tag}`) : '',
      ]
        .filter(Boolean)
        .join(', ')}
      onClick={() => onOpen(meeting)}>
      <span className={styles.blockTitle}>
        {tag === 'tentative' && <CircleQuestionMark className={styles.tagIcon} aria-hidden />}
        <span className={styles.blockName}>{title}</span>
      </span>
      <span className={styles.blockTime}>
        {compact ? clockOf(meeting.start, data.clock) : range}
      </span>
      {meeting.sourceIds.length > 1 && (
        <span className={styles.twins}>
          {meeting.sourceIds.slice(1).map((id) => (
            <span
              key={id}
              className={clsx(
                styles.dot,
                styles[`tone${data.sources.find((source) => source.id === id)?.color ?? 0}`],
              )}
            />
          ))}
        </span>
      )}
    </button>
  )
}
