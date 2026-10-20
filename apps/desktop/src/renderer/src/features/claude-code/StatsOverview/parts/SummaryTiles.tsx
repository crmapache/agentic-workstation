import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'
import { Tooltip } from '@amazing-ide/ui/Tooltip'

import styles from '../StatsOverview.module.scss'
import type { OverviewPartProps } from '../StatsOverview.types'
import { timeFoot } from '../StatsOverview.utils'
import { remainingOf } from '../../achievements.utils'
import { duration, shortDate, durationDelta, groupThousands } from '../../stats-format.utils'
import { useStatsStore } from '../../stats.store'

/**
 * Четыре плитки сверху: время в панели, дни подряд или рабочие дни, что получилось,
 * ачивки. На одном дне читаются иначе: «в день» об одном дне ничего не говорит, а «1/1» -
 * о рабочих днях.
 */
export const SummaryTiles = ({ overview }: OverviewPartProps) => {
  const { t } = useTranslation()
  const setScreen = useStatsStore((store) => store.setScreen)
  const { time, days, output, summary, nearest, oneDay, range } = overview
  const activeDots = days.dots.filter((dot) => dot.active).length

  const handleSeeAll = () => setScreen('achievements')

  return (
    <div className={styles.tiles}>
      <Card
        size="sm"
        title={t('claudeCode.stats.tiles.time', {
          tag: t(`claudeCode.stats.rangeTags.${range.key}`),
        })}>
        <div className={styles.body}>
          <span className={styles.figureRow}>
            <span className={styles.figure}>{duration(time.minutes)}</span>
            {time.delta !== null && (
              <span className={clsx(styles.figureNote, time.delta >= 0 ? styles.up : styles.down)}>
                {t('claudeCode.stats.tiles.vsPrev', { delta: durationDelta(time.delta) })}
              </span>
            )}
          </span>
          <span className={styles.foot}>{timeFoot(overview, t)}</span>
        </div>
      </Card>
      <Card
        size="sm"
        title={t(
          oneDay ? 'claudeCode.stats.tiles.daysInRow' : 'claudeCode.stats.tiles.daysAtWork',
        )}>
        <div className={styles.body}>
          <span className={styles.figureRow}>
            <span className={styles.figure}>
              {oneDay ? days.streak : days.active}
              <span className={styles.figureDim}>
                {oneDay
                  ? t('claudeCode.stats.tiles.dayUnit')
                  : t('claudeCode.stats.tiles.ofTotal', { count: days.total })}
              </span>
            </span>
            <span className={styles.figureNote}>
              {oneDay
                ? t('claudeCode.stats.tiles.best', { count: days.best })
                : t('claudeCode.stats.tiles.streak', { streak: days.streak, best: days.best })}
            </span>
          </span>
          <Tooltip
            label={t('claudeCode.stats.tiles.dots', {
              active: activeDots,
              count: days.dots.length,
            })}>
            <span className={styles.dots}>
              {days.dots.map((dot) => (
                <span
                  key={dot.date}
                  className={clsx(styles.dot, dot.active && styles.dotOn)}
                  aria-label={shortDate(dot.date)}
                />
              ))}
            </span>
          </Tooltip>
        </div>
      </Card>
      <Card size="sm" title={t('claudeCode.stats.tiles.output')}>
        <div className={styles.body}>
          <span className={styles.figureRow}>
            <span className={styles.figure}>{groupThousands(output.turns)}</span>
            <span className={styles.figureNote}>
              {t('claudeCode.stats.tiles.outputNote', {
                replies: t('claudeCode.stats.tiles.replies', { count: output.turns }),
                sessions: t('claudeCode.stats.tiles.sessions', { count: output.sessions }),
              })}
            </span>
          </span>
          <span className={styles.foot}>
            {t('claudeCode.stats.tiles.outputFoot', {
              files: groupThousands(output.filesTouched),
              forks: t('claudeCode.stats.tiles.forks', { count: output.forks }),
            })}
          </span>
        </div>
      </Card>
      <Card size="sm" title={t('claudeCode.stats.tiles.achievements')}>
        <div className={styles.body}>
          {/* Та же цифра, с которой начинается экран ачивок: сколько законченных. */}
          <span className={styles.figureRow}>
            <span className={styles.figure}>
              {summary.completed}
              <span className={styles.figureDim}>
                {t('claudeCode.stats.tiles.ofTotal', { count: summary.total })}
              </span>
            </span>
            <button type="button" className={styles.link} onClick={handleSeeAll}>
              {t('claudeCode.stats.tiles.seeAll')}
            </button>
          </span>
          <span className={styles.foot}>
            {nearest
              ? t('claudeCode.stats.tiles.next', {
                  name: t(`claudeCode.stats.achievements.items.${nearest.id}.name`),
                  left: remainingOf(nearest),
                })
              : t('claudeCode.stats.tiles.allDone')}
          </span>
        </div>
      </Card>
    </div>
  )
}
