import { RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import type { EndBannerProps } from '../RunModal.types'
import { endToneOf } from '../RunModal.utils'
import { endWords, endDetails } from '../../scenarios-run.utils'
import { isResumable } from '../../scenarios-runs.utils'
import { useScenarioActions } from '../../scenarios.actions'

/**
 * Итог законченного прогона над таймлайном (стол ACC): всё готово, остановлен человеком на
 * такой-то карточке или встал на поломке - её словами. Кончившийся прогон - не конец работы:
 * остановленный или упавший подхватывается с места той же головой.
 */
export const EndBanner = ({ run }: EndBannerProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions()

  const details = endDetails(t, run)

  const handleCarryOn = () => void actions.carryOn(run.id)

  return (
    <Notice
      tone={endToneOf(run.state)}
      detail={details.length > 0 && details.map((line) => <div key={line}>{line}</div>)}
      actions={
        isResumable(run) && (
          <Tooltip label={t('scenarios.run.carryOnHint')}>
            <Button size="sm" variant="tinted" icon={RotateCcw} onClick={handleCarryOn}>
              {t('scenarios.run.carryOn')}
            </Button>
          </Tooltip>
        )
      }>
      {endWords(t, run)}
    </Notice>
  )
}
