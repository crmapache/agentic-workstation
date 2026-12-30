import { memo } from 'react'
import { Frame } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isCanvas } from '@shared/artifacts'

import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../ArtifactsView.module.scss'
import type { ShelfTileProps } from '../ArtifactsView.types'
import { AccessBadge } from '../../AccessBadge/AccessBadge'
import { ArtifactMenu } from '../../ArtifactMenu/ArtifactMenu'
import { BrowserButton } from '../../BrowserButton/BrowserButton'
import { CommentCount } from '../../CommentCount/CommentCount'
import { Cover } from '../../Cover/Cover'
import { ShareButton } from '../../ShareButton/ShareButton'
import { useOpenArtifact } from '../../../../state/artifacts.queries'

/** Страница на полке: обложка, название и кто её видит, у холста - что это холст. Действия - по наведению. */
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
        {isCanvas(card) ? <BrowserButton card={card} /> : <ShareButton card={card} isCompact />}
        <ArtifactMenu card={card} />
      </div>
      <div className={styles.name}>
        <b className={styles.title}>{card.title}</b>
        <CommentCount count={card.comments} isFresh={card.fresh} />
      </div>
      <div className={styles.meta}>
        {isCanvas(card) && !card.waiting ? (
          <Badge variant="soft" size="xs" icon={Frame}>
            {t('artifacts.kinds.canvas')}
          </Badge>
        ) : (
          <AccessBadge card={card} />
        )}
      </div>
    </article>
  )
})

ShelfTile.displayName = 'ShelfTile'
