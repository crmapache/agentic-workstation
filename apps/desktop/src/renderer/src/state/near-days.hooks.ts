import { useTranslation } from 'react-i18next'

import type { NearDayWords } from '../lib/dates.utils'

/** Слова ближних дней: «Today», «Yesterday». */
export const useNearDays = (): NearDayWords => {
  const { t } = useTranslation()

  return {
    today: t('inbox.nearDays.today'),
    tomorrow: t('inbox.nearDays.tomorrow'),
    yesterday: t('inbox.nearDays.yesterday'),
  }
}
