import { Repeat, Workflow, FolderKanban } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { TrackerCardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import styles from '../CardScreen.module.scss'
import { repeatText } from '../CardScreen.utils'
import { placeLine } from '../../../../lib/place.utils'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/**
 * Где карточка лежит (колонка или день, лист и неделя), как повторяется и какой у неё сценарий с
 * его прогоном на машине.
 */
export const CardFacts = ({ card }: { card: TrackerCardWire }) => {
  const { t } = useTranslation()

  return (
    <ListGroup label={t('tracker.facts')}>
      <ListRow
        title={card.place.group}
        description={placeLine(card.place)}
        leading={<FolderKanban className={styles.factIcon} aria-hidden />}
      />
      {card.rule && (
        <ListRow
          title={repeatText(t, card.rule)}
          description={t('tracker.repeats')}
          leading={<Repeat className={styles.factIcon} aria-hidden />}
        />
      )}
      {card.scenario && (
        <ListRow
          title={card.scenario.name ?? t('tracker.scenarioGone')}
          description={
            card.run
              ? `${t('tracker.scenario')} · ${t(`tracker.runState.${card.run}`, { defaultValue: card.run })}`
              : t('tracker.scenario')
          }
          leading={<Workflow className={styles.factIcon} aria-hidden />}
        />
      )}
    </ListGroup>
  )
}
