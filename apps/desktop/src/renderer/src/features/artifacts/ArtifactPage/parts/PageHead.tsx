import { ArrowLeft, ExternalLink, MessageSquarePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../ArtifactPage.module.scss'
import type { PageHeadProps } from '../ArtifactPage.types'
import { useToChat, useOpenInBrowser } from '../../artifacts.hooks'
import { AccessBadge } from '../../AccessBadge/AccessBadge'
import { ArtifactMenu } from '../../ArtifactMenu/ArtifactMenu'
import { ColorButton } from '../../ColorButton/ColorButton'
import { ShareButton } from '../../ShareButton/ShareButton'
import { UpdateLink } from '../../UpdateLink/UpdateLink'
import { useArtifactsStore } from '../../../../state/artifacts.store'
import { useActiveProject } from '../../../../state/workspace.queries'

/** Шапка открытой страницы: назад на полку, имя, доступ и действия, под ней - неотпущенная правка. */
export const PageHead = ({ card }: PageHeadProps) => {
  const { t } = useTranslation()
  const close = useArtifactsStore((state) => state.close)
  const project = useActiveProject()
  const { canSend, toChat } = useToChat(card)
  const openInBrowser = useOpenInBrowser(card)

  return (
    <>
      <header className={styles.head}>
        <span className={styles.fixed}>
          <IconButton
            icon={ArrowLeft}
            label={t('artifacts.back')}
            onClick={() => close(project?.rootPath ?? '')}
          />
        </span>
        <h1 className={styles.title}>{card.title}</h1>
        <span className={styles.fixed}>
          <AccessBadge card={card} />
        </span>
        <div className={styles.actions}>
          <ColorButton card={card} />
          <div className={styles.toChat}>
            <Button variant="ghost" icon={MessageSquarePlus} disabled={!canSend} onClick={toChat}>
              {t('artifacts.toChat')}
            </Button>
          </div>
          <IconButton
            icon={ExternalLink}
            label={t('artifacts.browser.open')}
            onClick={openInBrowser}
          />
          <ShareButton card={card} variant="primary" />
          <ArtifactMenu card={card} size="md" />
        </div>
      </header>
      <div className={styles.divider} />
      {card.behind && (
        <div className={styles.behind}>
          <UpdateLink card={card} />
        </div>
      )}
    </>
  )
}
