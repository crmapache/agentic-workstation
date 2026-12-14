import { useTranslation } from 'react-i18next'

import type { MeridiemWords } from './clock.types'
import { useClockFormat } from './ide-prefs.queries'

/**
 * Подписи AM/PM для поля времени по формату часов IDE (ADR 0206): у 12-часового - циферблат и
 * выбор половины дня, у 24-часового - undefined, поле идёт 00…23. Каждый TimeField берёт его отсюда.
 */
export const useTimeFieldMeridiem = (): MeridiemWords | undefined => {
  const { t } = useTranslation()
  const format = useClockFormat()

  if (format === '24h') return undefined

  return { label: t('common.clock.half'), am: t('common.clock.am'), pm: t('common.clock.pm') }
}
