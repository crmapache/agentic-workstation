import { X, Copy, Clock, ListPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { IconButton } from '@amazing-ide/ui/IconButton'

import styles from '../ScenarioShelves.module.scss'
import type { ShelfRowActionsProps } from '../ScenarioShelves.types'
import { whenLabel } from '../../scenarios-hours.utils'
import { comingHours } from '../../scenarios-shelves-facts.utils'

/**
 * Что делают со сценарием: Run (у сломанного - «Fix it», в редактор), а отдельно от него -
 * очередь, час, копия и удаление. Run не гаснет от другого прогона: один сценарий можно
 * запускать сколько угодно раз. Очередь и часы горят, когда у сценария там что-то есть.
 */
export const ShelfRowActions = ({
  scenario,
  facts,
  hours,
  queued,
  actions,
}: ShelfRowActionsProps) => {
  const { t } = useTranslation()
  const next = comingHours(hours)[0]
  const clockLabel =
    next === undefined
      ? t('claudeCode.scenarios.shelves.schedule')
      : `${t('claudeCode.scenarios.shelves.schedule')} · ${t('claudeCode.scenarios.shelves.next', { when: whenLabel(next) })}`

  return (
    <span className={styles.actions}>
      <Button
        size="sm"
        onClick={() => (facts.broken ? actions.edit(scenario) : actions.run(scenario))}>
        {facts.broken
          ? t('claudeCode.scenarios.shelves.fix')
          : t('claudeCode.scenarios.shelves.run')}
      </Button>
      <span className={styles.icons}>
        <IconButton
          icon={ListPlus}
          size="sm"
          label={
            queued > 0
              ? t('claudeCode.scenarios.shelves.queued', { count: queued })
              : t('claudeCode.scenarios.shelves.queue')
          }
          {...(queued > 0 && { active: true })}
          aria-disabled={facts.broken}
          onClick={() => actions.queue(scenario)}
        />
        <IconButton
          icon={Clock}
          size="sm"
          label={clockLabel}
          {...(hours.length > 0 && { active: true })}
          aria-disabled={facts.broken}
          onClick={() => actions.when(scenario)}
        />
        <IconButton
          icon={Copy}
          size="sm"
          label={t('claudeCode.scenarios.shelves.duplicate')}
          onClick={() => actions.duplicate(scenario)}
        />
        <IconButton
          icon={X}
          size="sm"
          label={t('claudeCode.scenarios.shelves.delete')}
          onClick={() => actions.remove(scenario)}
        />
      </span>
    </span>
  )
}
