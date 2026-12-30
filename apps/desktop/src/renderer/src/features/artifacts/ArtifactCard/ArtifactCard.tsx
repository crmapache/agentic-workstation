import type { MouseEvent } from 'react'
import clsx from 'clsx'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isCanvas } from '@shared/artifacts'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Button } from '@agentic-workstation/ui/Button'
import { isAreaPress } from '@agentic-workstation/ui/Card.utils'
import { ICON_SCALE, ICON_STROKE } from '@agentic-workstation/ui/Icon.constants'
import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import { KIND_KEYS } from '../artifacts.constants'
import { kindOf } from '../artifacts.utils'
import { useCardFoldStore } from '../card-fold.store'
import { AccessBadge } from '../AccessBadge/AccessBadge'
import { BrowserButton } from '../BrowserButton/BrowserButton'
import { Cover } from '../Cover/Cover'
import { ShareButton } from '../ShareButton/ShareButton'
import { UpdateLink } from '../UpdateLink/UpdateLink'
import { useArtifact, artifactActions, useOpenArtifact } from '../../../state/artifacts.queries'
import styles from './ArtifactCard.module.scss'
import type { ArtifactCardProps } from './ArtifactCard.types'

/**
 * Страница строкой в ленте разговора, где её сделали: название, кто её видит, «Share» и «Open»; у холста
 * вместо доступа - кнопка браузера.
 * Обложка - под строкой, по нажатию: сразу раскрытая она занимала половину панели и отодвигала
 * разговор. Правка, которая ждёт человека, видна и у свёрнутой. Убрали страницу - остаётся строка
 * об этом, а не пустое место.
 */
export const ArtifactCard = ({ id }: ArtifactCardProps) => {
  const { t } = useTranslation()
  const card = useArtifact(id)
  const open = useOpenArtifact()
  const isExpanded = useCardFoldStore((state) => state.expanded[id] === true)
  const toggle = useCardFoldStore((state) => state.toggle)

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
  const handleToggle = () => toggle(id)

  // Строка раскрывает обложку вся, кроме своих кнопок и панели «Share», которая стоит внутри неё.
  const handleHeadClick = (event: MouseEvent<HTMLDivElement>) => {
    if (isAreaPress(event)) handleToggle()
  }

  return (
    <article className={styles.card}>
      <div className={styles.head} data-case={letterCase(card.title)} onClick={handleHeadClick}>
        <button
          type="button"
          className={styles.fold}
          aria-expanded={isExpanded}
          aria-label={t(isExpanded ? 'artifacts.card.collapse' : 'artifacts.card.expand', {
            title: card.title,
          })}
          onClick={handleToggle}>
          <ChevronRight
            className={clsx(styles.chevron, isExpanded && styles.chevronOpen)}
            size={ICON_SCALE.sm}
            strokeWidth={ICON_STROKE}
            aria-hidden
          />
        </button>
        <b className={styles.title}>{card.title}</b>
        <span className={styles.kind}>{t(KIND_KEYS[kindOf(card.kind)])}</span>
        <span className={styles.spacer} />
        {(!isCanvas(card) || card.waiting) && (
          <span className={styles.access}>
            <AccessBadge card={card} />
          </span>
        )}
        <div className={styles.actions}>
          {isCanvas(card) ? <BrowserButton card={card} /> : <ShareButton card={card} isCompact />}
          <Button size="sm" variant="primary" onClick={handleOpen}>
            {t('artifacts.open')}
          </Button>
        </div>
      </div>
      {card.behind && (
        <div className={styles.behind}>
          <UpdateLink card={card} />
        </div>
      )}
      {isExpanded && (
        <button
          type="button"
          className={styles.cover}
          aria-label={t('artifacts.openNamed', { title: card.title })}
          onClick={handleOpen}>
          <Cover card={card} />
        </button>
      )}
    </article>
  )
}
