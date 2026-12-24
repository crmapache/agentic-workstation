import { ArrowLeft, ExternalLink, MessageSquarePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useToChat, useOpenInBrowser } from '../artifacts.hooks'
import { AccessBadge } from '../AccessBadge/AccessBadge'
import { ArtifactMenu } from '../ArtifactMenu/ArtifactMenu'
import { ColorButton } from '../ColorButton/ColorButton'
import { PageFrame } from '../PageFrame/PageFrame'
import { ShareButton } from '../ShareButton/ShareButton'
import { UpdateLink } from '../UpdateLink/UpdateLink'
import { useArtifactsStore } from '../../../state/artifacts.store'
import { useActiveProject } from '../../../state/workspace.queries'
import styles from './ArtifactPage.module.scss'
import type { ArtifactPageProps } from './ArtifactPage.types'

/** Открытая страница во всю середину окна: под шапкой с действиями - сама страница. */
export const ArtifactPage = ({ card }: ArtifactPageProps) => {
  const { t } = useTranslation()
  const close = useArtifactsStore((state) => state.close)
  const project = useActiveProject()
  const { canSend, toChat } = useToChat(card)
  const openInBrowser = useOpenInBrowser(card)

  return (
    <div className={styles.view}>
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
      <PageFrame key={card.id} card={card} />
    </div>
  )
}
