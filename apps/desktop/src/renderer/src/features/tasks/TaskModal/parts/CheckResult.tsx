import { useTranslation } from 'react-i18next'

import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import type { CheckResultProps } from '../TaskModal.types'
import { CHECK_TONES, CLOCK_TICK_MS } from '../../tasks.constants'
import { useTaskWords } from '../../tasks.hooks'
import { useNow } from '../../../../lib/now.hooks'

/**
 * Последний итог проверки сохранённого задания (ADR 0241): когда, чем кончилась и, у сбоя, его
 * заголовок. Проверки ещё не было - строки нет.
 */
export const CheckResult = ({ task }: CheckResultProps) => {
  const { t } = useTranslation()
  const words = useTaskWords()
  const now = useNow(true, CLOCK_TICK_MS)
  const { at, outcome, detail } = task.checkState

  if (!at || !outcome) return null

  return (
    <NoteLine
      label={t('tasks.form.check.last')}
      tone={CHECK_TONES[outcome]}
      meta={words.moment(at, now)}>
      {[t(`tasks.form.check.outcomes.${outcome}`), detail.split('\n')[0]]
        .filter(Boolean)
        .join(': ')}
    </NoteLine>
  )
}
