import clsx from 'clsx'
import { X, Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { IconButton } from '@amazing-ide/ui/IconButton'

import styles from '../ScenarioScheduleBand.module.scss'
import type { TimetableRowProps } from '../ScenarioScheduleBand.types'
import { answerChips, minutesOfDay } from '../../scenarios-forms.utils'
import { countdown, clockLabel, weekdayName } from '../../scenarios-hours.utils'
import { momentLabel } from '../../scenarios-moments.utils'
import { ScenarioFormsAnswers } from '../../ScenarioFormsAnswers/ScenarioFormsAnswers'

/**
 * Строка расписания: час в жёлобе (консольным шрифтом - показание часов) и под ним одно слово о
 * часе - «missed» или сколько ждать; справа имя, ритм и ответы чипами. Сценарий, которого нет ни
 * на одной полке, - серой строкой: с ней осталось одно дело, удалить.
 */
export const TimetableRow = ({ row, now, onEdit, onRemove, onRunNow }: TimetableRowProps) => {
  const { t } = useTranslation()
  const { schedule, scenario, missed } = row
  const rhythm = t(`claudeCode.scenarios.schedule.repeats.${schedule.repeat}`, {
    day: weekdayName(schedule.weekday, 'long'),
  })
  const words = {
    todayAt: (clock: string) => t('claudeCode.scenarios.todayAt', { clock }),
    yesterdayAt: (clock: string) => t('claudeCode.scenarios.yesterdayAt', { clock }),
  }
  const hasAnswers = answerChips(schedule.inputs).length > 0

  const handleEdit = () => onEdit(row)

  const handleRemove = () => onRemove(row)

  const handleRunNow = () => onRunNow(row)

  return (
    <li className={clsx(styles.row, !scenario && styles.orphan)}>
      {/* Пропущенный час стоит по моменту пропуска, а не по нынешнему часу записи. */}
      <span className={styles.gutter}>
        <span className={styles.clock}>
          {clockLabel(missed ? minutesOfDay(row.at) : schedule.at)}
        </span>
        <span className={clsx(styles.away, missed && styles.awayMissed)}>
          {missed
            ? t('claudeCode.scenarios.schedule.missed')
            : t('claudeCode.scenarios.schedule.inTime', { time: countdown(row.at - now) })}
        </span>
      </span>

      <span className={styles.text}>
        <span className={styles.name}>
          {scenario?.name ?? t('claudeCode.scenarios.schedule.orphan')}
        </span>
        <span className={styles.facts}>
          <span className={styles.rhythm}>{rhythm}</span>
          {/* Ритм, пропустивший свой час, говорит об этом до следующего сработавшего. */}
          {!missed && schedule.repeat !== 'once' && schedule.missedAt > 0 && (
            <span className={styles.missedNote}>
              {t('claudeCode.scenarios.schedule.missedAt', {
                when: momentLabel(schedule.missedAt, words, now),
              })}
            </span>
          )}
          {hasAnswers ? (
            <ScenarioFormsAnswers inputs={schedule.inputs} />
          ) : (
            <span className={styles.noAnswers}>{t('claudeCode.scenarios.schedule.noAnswers')}</span>
          )}
        </span>
      </span>

      <span className={styles.actions}>
        {missed && scenario && (
          <Button size="sm" variant="primary" onClick={handleRunNow}>
            {t('claudeCode.scenarios.schedule.runNow')}
          </Button>
        )}
        {scenario && (
          <IconButton
            icon={Pencil}
            size="sm"
            label={t('claudeCode.scenarios.schedule.edit')}
            onClick={handleEdit}
          />
        )}
        <IconButton
          icon={X}
          size="sm"
          label={t('claudeCode.scenarios.schedule.remove')}
          onClick={handleRemove}
        />
      </span>
    </li>
  )
}
