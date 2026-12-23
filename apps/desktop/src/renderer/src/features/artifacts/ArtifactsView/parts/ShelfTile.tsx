import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { Avatar } from '@agentic-workstation/ui/Avatar'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import styles from '../ArtifactsView.module.scss'
import type { ShelfTileProps } from '../ArtifactsView.types'
import { AccessBadge } from '../../AccessBadge/AccessBadge'
import { ArtifactMenu } from '../../ArtifactMenu/ArtifactMenu'
import { CommentCount } from '../../CommentCount/CommentCount'
import { Cover } from '../../Cover/Cover'
import { ShareButton } from '../../ShareButton/ShareButton'
import { useArtifactsStore } from '../../../../state/artifacts.store'
import { projectAvatar } from '../../../../state/project-avatar.utils'

/** Страница на полке: обложка, название, чья и кто её видит. Действия - по наведению. */
export const ShelfTile = memo(({ card, onPress }: ShelfTileProps) => {
  const { t } = useTranslation()
  const open = useArtifactsStore((state) => state.open)

  return (
    <article className={styles.tile} data-artifact={card.id}>
      <button
        type="button"
        className={styles.cover}
        aria-label={t('artifacts.openNamed', { title: card.title })}
        onMouseDown={(event) => onPress(event, card)}
        onClick={() => open(card.id)}>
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
        {card.project && (
          <span className={styles.owner}>
            <Avatar {...projectAvatar({ name: card.project })} size="xs" />
            <span className={styles.project} data-case={letterCase(card.project)}>
              {card.project}
            </span>
          </span>
        )}
        <span className={styles.access}>
          <AccessBadge card={card} />
        </span>
      </div>
    </article>
  )
})

ShelfTile.displayName = 'ShelfTile'
