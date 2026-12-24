import { Undo2, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../ArtifactsView.module.scss'
import type { TrashTileProps } from '../ArtifactsView.types'
import { daysLeft } from '../ArtifactsView.utils'
import { Cover } from '../../Cover/Cover'
import { artifactActions } from '../../../../state/artifacts.queries'

/** Убранная страница: приглушённая обложка, сколько ей осталось, вернуть и стереть. */
export const TrashTile = ({ card, now, onErase }: TrashTileProps) => {
  const { t } = useTranslation()

  return (
    <article className={styles.tile} data-artifact={card.id}>
      <div className={styles.faded}>
        <Cover card={card} />
      </div>
      <div className={styles.name}>
        <b className={styles.title}>{card.title}</b>
      </div>
      <div className={styles.meta}>
        <span className={styles.left}>
          {t('artifacts.trash.left', { count: daysLeft(card, now) })}
        </span>
        <IconButton
          size="sm"
          icon={Undo2}
          label={t('artifacts.trash.restore')}
          onClick={() => void artifactActions.untrash([card.id])}
        />
        <IconButton
          size="sm"
          icon={Trash2}
          label={t('artifacts.trash.eraseOne')}
          onClick={onErase}
        />
      </div>
    </article>
  )
}
