import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import styles from '../ArtifactsView.module.scss'
import type { ShelfTileProps } from '../ArtifactsView.types'
import { AccessBadge } from '../../AccessBadge/AccessBadge'
import { ArtifactMenu } from '../../ArtifactMenu/ArtifactMenu'
import { CommentCount } from '../../CommentCount/CommentCount'
import { Cover } from '../../Cover/Cover'
import { ShareButton } from '../../ShareButton/ShareButton'
import { useOpenArtifact } from '../../../../state/artifacts.queries'

/** Страница на полке: обложка, название и кто её видит. Действия - по наведению. */
export const ShelfTile = memo(({ card, onPress }: ShelfTileProps) => {
  const { t } = useTranslation()
  const open = useOpenArtifact()

  return (
    <article className={styles.tile} data-artifact={card.id}>
      <button
        type="button"
        className={styles.cover}
        aria-label={t('artifacts.openNamed', { title: card.title })}
        onMouseDown={(event) => onPress(event, card)}
        onClick={() => open(card)}>
        <Cover card={card} />
      </button>
      <div className={styles.tileActions}>
        <ShareButton card={card} isCompact />
        <ArtifactMenu card={card} />
      </div>
      <div className={styles.name}>
        <b className={styles.title}>{card.title}</b>
        <CommentCount count={card.comments} isFresh={card.fresh} />
      </div>
      <div className={styles.meta}>
        <AccessBadge card={card} />
      </div>
    </article>
  )
})

ShelfTile.displayName = 'ShelfTile'
