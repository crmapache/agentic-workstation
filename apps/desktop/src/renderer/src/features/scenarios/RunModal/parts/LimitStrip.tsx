import { useTranslation } from 'react-i18next'

import { Notice } from '@agentic-workstation/ui/Notice'

import type { LimitStripProps } from '../RunModal.types'
import { limitWords } from '../../scenarios-run.utils'
import { useClockFormat } from '../../../../state/ide-prefs.queries'

/**
 * Строка LIMIT, пока прогон пережидает лимит, которого ни у одного аккаунта нет в запасе: чей,
 * какое окно и когда пойдёт сам. Пауза, которая молчит о себе, читается как забытая. Resume в
 * шапке пробует сейчас, а не в тот час.
 */
export const LimitStrip = ({ limit }: LimitStripProps) => {
  const { t } = useTranslation()
  const clockFormat = useClockFormat()

  return (
    <Notice tone="warning" label={t('scenarios.run.limit.label')}>
      {limitWords(t, limit, clockFormat)}
    </Notice>
  )
}
