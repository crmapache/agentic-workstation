import { TreePine } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { MenuItem } from '@amazing-ide/ui/MenuItem'

import { useHolidayStore } from '../holiday.store'

/**
 * Только в dev: посмотреть праздничный слой (гирлянда, снег) в обычный день - Auto, On,
 * Off по кругу. В сборке этой строки нет, а слой решает календарь (holiday.hooks.ts).
 */
export const HolidayDevItem = () => {
  const { t } = useTranslation()
  const override = useHolidayStore((store) => store.override)
  const cycle = useHolidayStore((store) => store.cycle)

  return (
    <MenuItem
      icon={TreePine}
      iconTone="neutral"
      label={t('claudeCode.holiday.devLabel')}
      description={t('claudeCode.holiday.devSub')}
      hint={t(`claudeCode.holiday.values.${override}`)}
      onSelect={cycle}
    />
  )
}
