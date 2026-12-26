import { memo, useRef } from 'react'
import { ArrowUp, ArrowDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { mondayOf } from '@shared/tracker-days'

import { Button } from '@agentic-workstation/ui/Button'

import { WEEKS_MORE } from './WeekBoard.constants'
import { useAwayWeek, usePageWidth, useWeekBoard } from './WeekBoard.hooks'
import styles from './WeekBoard.module.scss'
import type { WeekBoardProps } from './WeekBoard.types'
import { PastWeeks } from './parts/PastWeeks'
import { UndatedTray } from './parts/UndatedTray'
import { WeekRail } from './parts/WeekRail'
import { WeekSheet } from './parts/WeekSheet'

/**
 * Недельный лист (ADR 0289): ряд - неделя, колонка - день, место карточки - её срок. Текущая неделя
 * сверху, будущие ниже, прошлые раскрываются списком над ней; карточки без срока - за кнопкой
 * справа. Ушёл далеко - «This week» возвращает.
 */
export const WeekBoard = memo(({ list }: WeekBoardProps) => {
  const { t } = useTranslation()
  const scroller = useRef<HTMLDivElement | null>(null)
  const page = useRef<HTMLDivElement | null>(null)
  const width = usePageWidth(page)
  const { away, handleScroll, toCurrent } = useAwayWeek(scroller)
  const board = useWeekBoard(list)
  const thisWeek = mondayOf(board.today)

  return (
    <>
      <div ref={scroller} className={styles.scroller} data-board-scroll="" onScroll={handleScroll}>
        <div className={styles.page}>
          <div ref={page} className={styles.weeks}>
            <WeekRail
              pastCount={board.past.length}
              isPastOpen={board.isPastOpen}
              onTogglePast={board.togglePast}
              left={board.left}
              onMoveLeft={() => void board.moveLeft()}
              undated={board.undated}
              isTrayOpen={board.isTrayOpen}
              onToggleTray={board.toggleTray}
            />
            {board.isPastOpen && (
              <PastWeeks
                weeks={board.past}
                opened={board.opened}
                onToggle={board.toggleWeek}
                daysOf={board.daysOf}
                today={board.today}
                width={width}
              />
            )}
            {board.isTrayOpen && <UndatedTray group={board.undated} />}
            {board.weeks.map((monday) => (
              <div
                key={monday}
                className={styles.week}
                data-this-week={monday === thisWeek ? '' : undefined}>
                <WeekSheet
                  monday={monday}
                  days={board.daysOf(monday)}
                  today={board.today}
                  width={width}
                />
              </div>
            ))}
            <div className={styles.tail}>
              <Button variant="dashed" icon={ArrowDown} onClick={board.showMoreWeeks}>
                {t('tracker.week.showMore', { count: WEEKS_MORE })}
              </Button>
            </div>
          </div>
        </div>
      </div>
      {away && (
        <div className={styles.back}>
          <Button
            variant="secondary"
            size="sm"
            icon={away === 'up' ? ArrowUp : ArrowDown}
            onClick={toCurrent}>
            {t('tracker.week.thisWeek')}
          </Button>
        </div>
      )}
    </>
  )
})

WeekBoard.displayName = 'WeekBoard'
