import { useTranslation } from 'react-i18next'

import type { GoalSummary } from '@shared/goals'
import type { TaskWritingFailure } from '@shared/task-author'
import { nextDue } from '@shared/task-clock'
import { spentToday } from '@shared/task-spend'
import { isNextSkipped } from '@shared/tasks'
import type { Task, TaskRunState, TaskSchedule, TaskRunSummary } from '@shared/tasks'

import {
  clockLabel,
  momentLabel,
  weekdayNames,
  dayHeadingLabel,
  weekdayDayLabel,
} from '../../lib/dates.utils'
import { useClockFormat } from '../../state/ide-prefs.queries'
import { scheduleWords } from './tasks.utils'

/**
 * Ритм, моменты и поручения словами окна: «Every 30 min, 9:00 AM - 6:00 PM on weekdays»,
 * «Tomorrow 09:00», «Waiting: Corey's reply · next check 14:20».
 */
export const useTaskWords = () => {
  const { t } = useTranslation()
  const clockFormat = useClockFormat()
  const names = weekdayNames()

  /** Шаг interval в строке ритма: «30 min», «hour», «2 hours». */
  const step = (minutes: number) =>
    minutes % 60 === 0
      ? t('tasks.schedule.steps.hours', { count: minutes / 60 })
      : t('tasks.schedule.steps.minutes', { count: minutes })

  const schedule = (value: TaskSchedule) => {
    const words = scheduleWords(value, {
      weekday: (day) => names[day - 1] ?? '',
      date: weekdayDayLabel,
      step,
      format: clockFormat,
    })
    const rhythm = t(`tasks.schedule.${words.key}`, words.values)

    return words.on
      ? t(`tasks.schedule.on.${words.on.key}`, { rhythm, days: words.on.days })
      : rhythm
  }

  const near = {
    today: t('inbox.nearDays.today'),
    tomorrow: t('inbox.nearDays.tomorrow'),
    yesterday: t('inbox.nearDays.yesterday'),
  }

  const moment = (ms: number, now: number) => momentLabel(ms, now, near, clockFormat)

  /** День заголовком группы прогонов: «Today», «Wed, Nov 18». */
  const day = (ms: number, now: number) => dayHeadingLabel(ms, now, near)

  /**
   * Ближайший срок задания по расписанию: «Next Today 09:00»; пропущенный - следующий за ним и
   * какой пропущен; выключенное - «Paused».
   */
  const next = (task: Pick<Task, 'enabled' | 'nextAt' | 'skipAt' | 'schedule'>, now: number) => {
    if (!task.enabled || !task.nextAt) return t('tasks.row.paused')
    if (!isNextSkipped(task)) return t('tasks.row.next', { when: moment(task.nextAt, now) })

    return t('tasks.row.nextSkipping', {
      when: moment(nextDue(task.schedule, task.nextAt), now),
      skipped: moment(task.nextAt, now),
    })
  }

  /**
   * Поручение строкой (ADR 0080): «Until done», работает, ждёт тебя или чего ждёт во сне - с
   * ближайшей проверкой и сроком пробуждения.
   */
  const goal = (life: GoalSummary | null, state: TaskRunState | null, now: number) => {
    const head = t('tasks.row.untilDone')

    if (!life || !state) return head
    if (state === 'running') return `${head} · ${t('tasks.row.working')}`
    if (state === 'waiting') return `${head} · ${t('tasks.row.waitingYou')}`
    if (state !== 'sleeping' || !life.wait) return head

    return [
      t('tasks.row.sleeping', { reason: life.wait.reason }),
      life.nextCheckAt ? t('tasks.row.nextCheck', { when: moment(life.nextCheckAt, now) }) : '',
      life.wait.until ? t('tasks.row.wakesAt', { when: moment(life.wait.until, now) }) : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  /**
   * Почему ИИ не написал задание в фоне (ADR 0213): его код словами окна, у отказа CLI - с его
   * словами; написанное не сохранилось - причиной сервиса заданий.
   */
  const writingFailure = (failure: TaskWritingFailure) =>
    failure.error === 'notSaved'
      ? t('tasks.form.author.errors.notSaved', { reason: t(`tasks.codes.${failure.code}`) })
      : t(`tasks.form.author.errors.${failure.error}`, {
          detail: failure.detail || t('tasks.form.author.noDetail'),
        })

  /**
   * Фоновая работа задания по расписанию в строке (ADR 0241, 0243, 0244): идёт проверка, сколько
   * запусков ждёт, сколько потрачено сегодня и из какого потолка.
   */
  const background = (task: Task, checking: boolean, queued: number, now: number): string[] => {
    const spent = spentToday(task, now)

    return [
      checking ? t('tasks.row.checking') : '',
      queued > 0 ? t('tasks.row.queued', { count: queued }) : '',
      task.dailyBudgetUsd > 0
        ? t('tasks.row.spentOf', { spent: usd(spent), cap: usd(task.dailyBudgetUsd) })
        : spent > 0
          ? t('tasks.row.spent', { spent: usd(spent) })
          : '',
    ]
  }

  /** Метка прогона: у пропуска - его причина коротко («No news»), иначе состояние. */
  const state = (run: Pick<TaskRunSummary, 'state' | 'skip'>) =>
    run.state === 'skipped' && run.skip
      ? t(`tasks.skipStates.${run.skip}`)
      : t(`tasks.states.${run.state}`)

  /**
   * Почему срок прошёл без прогона; свёрнутые подряд (ADR 0241) - сколько раз и до какого часа,
   * сбой проверки - её заголовком.
   */
  const skip = (run: Pick<TaskRunSummary, 'skip' | 'folded' | 'endedAt' | 'detail'>) => {
    const why = run.skip ? t(`tasks.skips.${run.skip}`) : ''
    const times =
      run.folded > 1
        ? t('tasks.row.folded', { count: run.folded, last: clockLabel(run.endedAt, clockFormat) })
        : ''

    // Число повторов - первым: длинная причина сбоя режется в конце строки, а не оно.
    return (times ? [times, run.detail] : [why, run.detail]).filter(Boolean).join(' · ')
  }

  return { schedule, moment, day, next, goal, writingFailure, background, state, skip }
}

/** Доллары строкой окна: центы, без лишних нулей у целых. */
const usd = (amount: number): string =>
  Number.isInteger(amount) ? String(amount) : amount.toFixed(2)
