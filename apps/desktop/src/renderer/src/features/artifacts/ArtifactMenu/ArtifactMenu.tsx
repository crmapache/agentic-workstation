import { useState } from 'react'
import {
  Copy,
  Link,
  Trash2,
  History,
  ExternalLink,
  MoreHorizontal,
  MessageSquarePlus,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isCanvas } from '@shared/artifacts'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSeparator } from '@agentic-workstation/ui/MenuSeparator'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { useToChat, useOpenInBrowser } from '../artifacts.hooks'
import { paletteOf } from '../artifacts.utils'
import { PalettePicker } from '../PalettePicker/PalettePicker'
import { VersionsModal } from '../VersionsModal/VersionsModal'
import { artifactActions } from '../../../state/artifacts.queries'
import styles from './ArtifactMenu.module.scss'
import type { ArtifactDialog, ArtifactMenuProps } from './ArtifactMenu.types'

/** Остальное, что делают со страницей: в чат, в браузер, копия, прежние версии, цвет, в корзину. */
export const ArtifactMenu = ({ card, size = 'sm' }: ArtifactMenuProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const [dialog, setDialog] = useState<ArtifactDialog | null>(null)
  const { canSend, toChat, copyLink } = useToChat(card)
  const openInBrowser = useOpenInBrowser(card)

  const run = (act: () => void) => () => {
    popover.close()
    act()
  }
  const handleTrash = () => {
    setDialog(null)
    void artifactActions.trash([card.id])
  }

  return (
    <>
      <IconButton
        {...popover.triggerProps}
        icon={MoreHorizontal}
        label={t('artifacts.menu.more')}
        size={size}
      />
      <Popover {...popover.popoverProps} placement="anchorEnd">
        {popover.isOpen && (
          <Menu label={card.title} autoFocus>
            <MenuItem
              icon={MessageSquarePlus}
              label={t('artifacts.menu.toChat')}
              disabled={!canSend}
              onSelect={run(toChat)}
            />
            <MenuItem icon={Link} label={t('artifacts.menu.copyLink')} onSelect={run(copyLink)} />
            <MenuItem
              icon={ExternalLink}
              label={t('artifacts.browser.open')}
              onSelect={run(openInBrowser)}
            />
            <MenuItem
              icon={Copy}
              label={t('artifacts.menu.duplicate')}
              onSelect={run(() => void artifactActions.duplicate(card.id))}
            />
            <MenuItem
              icon={History}
              label={t('artifacts.menu.versions')}
              onSelect={run(() => setDialog('versions'))}
            />
            {!isCanvas(card) && (
              <div className={styles.color}>
                <span className={styles.label}>{t('artifacts.color')}</span>
                <PalettePicker
                  value={paletteOf(card.palette)}
                  onPick={(palette) => void artifactActions.setPalette(card.id, palette)}
                />
              </div>
            )}
            <MenuSeparator />
            <MenuItem
              icon={Trash2}
              danger
              label={t('artifacts.menu.trash')}
              // Приватную корзина вернёт как была: спрашивать не о чем. У публичной закроется ссылка.
              onSelect={run(() => (card.link ? setDialog('trash') : handleTrash()))}
            />
          </Menu>
        )}
      </Popover>
      {dialog === 'versions' && <VersionsModal card={card} onClose={() => setDialog(null)} />}
      {dialog === 'trash' && (
        <ConfirmDialog
          open
          tone="primary"
          title={t('artifacts.trash.askTitle')}
          subject={card.title}
          note={t('artifacts.trash.askLink')}
          cancelLabel={t('common.cancel')}
          confirmLabel={t('artifacts.menu.trash')}
          onClose={() => setDialog(null)}
          onConfirm={handleTrash}
        />
      )}
    </>
  )
}
