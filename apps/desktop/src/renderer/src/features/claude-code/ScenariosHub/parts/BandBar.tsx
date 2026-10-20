import { useTranslation } from 'react-i18next'

import { Tabs } from '@amazing-ide/ui/Tabs'

import { HUB_TICK_MS } from '../ScenariosHub.constants'
import styles from '../ScenariosHub.module.scss'
import type { BandBarProps } from '../ScenariosHub.types'
import { useNow } from '../../clock.hooks'
import { bandCounts, moneyLabel, spentToday } from '../../scenarios-hub.utils'
import { pastRuns } from '../../scenarios-runs.utils'
import { SCENARIO_BANDS } from '../../scenarios.constants'
import { useScenariosStore } from '../../scenarios.store'
import type { ScenariosBand } from '../../scenarios.types'
import { useGrowthFlash } from '../../../../lib/growth-flash.hooks'

/**
 * Ряд полос хаба со счётчиками и справа - один факт выбранной полосы: у прогонов - сколько они
 * стоили сегодня и сколько прошлых хранится, у очереди - что она по одному, у часов - что они
 * идут, только пока IDE открыта.
 */
export const BandBar = ({ project, band, view, live }: BandBarProps) => {
  const { t } = useTranslation()
  const updateHub = useScenariosStore((store) => store.updateHub)
  const now = useNow(true, HUB_TICK_MS)
  const counts = bandCounts(view, live, now)
  // Поставил в очередь - остался на полке: ответ на нажатие - вспышка счёта «Queue».
  const queueFlash = useGrowthFlash(view ? counts.queue : null)
  const items = SCENARIO_BANDS.map((id) => ({
    id,
    label: t(`claudeCode.scenarios.hub.bands.${id}`),
    count: counts[id],
    flash: id === 'queue' ? queueFlash : 0,
  }))
  const kept = view ? pastRuns(view.runs, live).length : 0
  const notes: Record<ScenariosBand, string> = {
    scenarios: '',
    runs: view
      ? [
          t('claudeCode.scenarios.hub.spentToday', {
            amount: moneyLabel(spentToday(view.runs, live, now)),
          }),
          t('claudeCode.scenarios.hub.runsKept', { count: kept }),
        ].join(' · ')
      : '',
    queue: t('claudeCode.scenarios.hub.queueNote'),
    schedule: t('claudeCode.scenarios.hub.scheduleNote'),
  }

  const handleChange = (next: ScenariosBand) => updateHub(project.rootPath, () => ({ band: next }))

  return (
    <div className={styles.bands}>
      <Tabs
        label={t('claudeCode.scenarios.hub.bandsLabel')}
        items={items}
        value={band}
        onChange={handleChange}
      />
      {notes[band] && <span className={styles.bandNote}>{notes[band]}</span>}
    </div>
  )
}
