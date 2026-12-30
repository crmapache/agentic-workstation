import { useEffect } from 'react'
import clsx from 'clsx'
import { ArrowLeft, ExternalLink, MessageSquarePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isCanvas } from '@shared/artifacts'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../ArtifactPage.module.scss'
import type { PageHeadProps } from '../ArtifactPage.types'
import { useToChat, useOpenInBrowser } from '../../artifacts.hooks'
import { AccessBadge } from '../../AccessBadge/AccessBadge'
import { ArtifactMenu } from '../../ArtifactMenu/ArtifactMenu'
import { CanvasTools } from '../../CanvasTools/CanvasTools'
import { ColorButton } from '../../ColorButton/ColorButton'
import { ShareButton } from '../../ShareButton/ShareButton'
import { UpdateLink } from '../../UpdateLink/UpdateLink'
import { VersionMenu } from '../../VersionMenu/VersionMenu'
import { VersionStrip } from '../../VersionStrip/VersionStrip'
import { useArtifactVersions } from '../../../../state/artifacts.queries'
import { useArtifactsStore } from '../../../../state/artifacts.store'

/**
 * Шапка открытой страницы: назад на полку, имя, версия и действия, под ней - какую прежнюю версию смотрят и
 * неотпущенная правка. У холста вместо цвета и доступа - ширина и выбор элемента: он всегда приватный.
 */
export const PageHead = ({ page }: PageHeadProps) => {
  const { t } = useTranslation()
  const { close, showVersion, setWidth } = useArtifactsStore()
  const { card, projectPath, version, width } = page
  const { data: known, isPlaceholderData: isStale } = useArtifactVersions(card)
  const isGone = !isStale && known !== undefined && !known.some(({ id }) => id === version)
  const { canSend, toChat } = useToChat(card)
  const openInBrowser = useOpenInBrowser(card, version === card.version ? null : version)
  const isPage = !isCanvas(card)
  const versions = {
    card,
    version,
    onPick: (next: string | null) => showVersion(projectPath, next),
  }

  // Старую версию, которую смотрят, могла вытеснить новая: вместо страницы без подписи - показанная.
  useEffect(() => {
    if (isGone) showVersion(projectPath, null)
  }, [isGone, showVersion, projectPath])

  return (
    <>
      <header className={styles.head}>
        <span className={styles.fixed}>
          <IconButton
            icon={ArrowLeft}
            label={t('artifacts.back')}
            onClick={() => close(projectPath)}
          />
        </span>
        <h1 className={styles.title}>{card.title}</h1>
        {(isPage || card.waiting) && (
          <span className={styles.fixed}>
            <AccessBadge card={card} />
          </span>
        )}
        <div className={styles.actions}>
          <div className={clsx(isPage && styles.wide)}>
            <VersionMenu {...versions} />
          </div>
          {isPage ? (
            <ColorButton card={card} />
          ) : (
            <CanvasTools
              card={card}
              width={width}
              onWidth={(next) => setWidth(projectPath, next)}
            />
          )}
          <div className={styles.wide}>
            <Button variant="ghost" icon={MessageSquarePlus} disabled={!canSend} onClick={toChat}>
              {t('artifacts.toChat')}
            </Button>
          </div>
          <IconButton
            icon={ExternalLink}
            label={t('artifacts.browser.open')}
            onClick={openInBrowser}
          />
          {isPage && <ShareButton card={card} variant="primary" />}
          <ArtifactMenu card={card} size="md" />
        </div>
      </header>
      <div className={styles.divider} />
      {version !== card.version && (
        <div className={styles.behind}>
          <VersionStrip {...versions} />
        </div>
      )}
      {card.behind && (
        <div className={styles.behind}>
          <UpdateLink card={card} />
        </div>
      )}
    </>
  )
}
