import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import { KIND_KEYS } from '../artifacts.constants'
import { kindOf } from '../artifacts.utils'
import { AccessBadge } from '../AccessBadge/AccessBadge'
import { Cover } from '../Cover/Cover'
import { ShareButton } from '../ShareButton/ShareButton'
import { UpdateLink } from '../UpdateLink/UpdateLink'
import { useArtifact, artifactActions, useOpenArtifact } from '../../../state/artifacts.queries'
import styles from './ArtifactCard.module.scss'
import type { ArtifactCardProps } from './ArtifactCard.types'

/**
 * Страница карточкой в ленте разговора, где её сделали: видно, что вышло, и открыть можно одним
 * нажатием. Убрали её - остаётся строка об этом, а не пустое место.
 */
export const ArtifactCard = ({ id }: ArtifactCardProps) => {
  const { t } = useTranslation()
  const card = useArtifact(id)
  const open = useOpenArtifact()

  if (!card)
    return <NoteLine label={t('artifacts.card.label')}>{t('artifacts.card.gone')}</NoteLine>
  if (card.trashedAt !== null) {
    const restore = (
      <Button size="sm" onClick={() => void artifactActions.untrash([id])}>
        {t('artifacts.trash.restore')}
      </Button>
    )

    return (
      <NoteLine label={t('artifacts.card.label')} action={restore}>
        {t('artifacts.card.trashed')}
      </NoteLine>
    )
  }

  const handleOpen = () => open(card)

  return (
    <article className={styles.card}>
      <button
        type="button"
        className={styles.cover}
        aria-label={t('artifacts.openNamed', { title: card.title })}
        onClick={handleOpen}>
        <Cover card={card} />
      </button>
      <div className={styles.about}>
        <b className={styles.title}>{card.title}</b>
        <div className={styles.meta}>
          <AccessBadge card={card} />
          <span className={styles.kind}>{t(KIND_KEYS[kindOf(card.kind)])}</span>
        </div>
      </div>
      {card.behind && (
        <div className={styles.behind}>
          <UpdateLink card={card} />
        </div>
      )}
      <div className={styles.actions}>
        <ShareButton card={card} size="sm" />
        <Button size="sm" variant="primary" onClick={handleOpen}>
          {t('artifacts.open')}
        </Button>
      </div>
    </article>
  )
}
