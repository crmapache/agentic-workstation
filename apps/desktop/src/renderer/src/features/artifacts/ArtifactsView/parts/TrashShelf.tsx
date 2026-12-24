import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import styles from '../ArtifactsView.module.scss'
import type { TrashShelfProps } from '../ArtifactsView.types'
import { spaceLabel } from '../../../../state/account-space.utils'
import { artifactActions } from '../../../../state/artifacts.queries'
import { TrashTile } from './TrashTile'

/**
 * Корзина проекта (ADR 0285): убранные страницы, сколько им ещё лежать, вернуть или стереть. Стереть -
 * навсегда, поэтому только с вопросом.
 */
export const TrashShelf = ({ cards, trash, now }: TrashShelfProps) => {
  const { t } = useTranslation()
  const [erasing, setErasing] = useState<readonly string[]>([])
  const picked = trash.filter((card) => erasing.includes(card.id))
  const size = spaceLabel(picked.reduce((sum, card) => sum + card.size, 0))

  const handleErase = () => {
    setErasing([])
    void artifactActions.erase(picked.map((card) => card.id))
  }

  return (
    <section className={styles.day}>
      <div className={styles.trashHead}>
        <h2 className={styles.dayName}>{t('artifacts.trash.kept')}</h2>
        <Button size="sm" onClick={() => setErasing(trash.map((card) => card.id))}>
          {t('artifacts.trash.empty')}
        </Button>
      </div>
      <div className={styles.grid}>
        {cards.map((card) => (
          <TrashTile key={card.id} card={card} now={now} onErase={() => setErasing([card.id])} />
        ))}
      </div>
      <ConfirmDialog
        open={picked.length > 0}
        title={t('artifacts.trash.eraseTitle', { count: picked.length })}
        subject={picked.map((card) => card.title).join(', ')}
        note={t('artifacts.trash.eraseNote', { size })}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('artifacts.trash.erase')}
        onClose={() => setErasing([])}
        onConfirm={handleErase}
      />
    </section>
  )
}
