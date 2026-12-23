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

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSeparator } from '@agentic-workstation/ui/MenuSeparator'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { useToChat } from '../artifacts.hooks'
import { paletteOf } from '../artifacts.utils'
import { PalettePicker } from '../PalettePicker/PalettePicker'
import { VersionsModal } from '../VersionsModal/VersionsModal'
import { openLink } from '../../../lib/open-link'
import { spaceLabel } from '../../../state/account-space.utils'
import { artifactActions } from '../../../state/artifacts.queries'
import styles from './ArtifactMenu.module.scss'
import type { ArtifactDialog, ArtifactMenuProps } from './ArtifactMenu.types'

/** Остальное, что делают со страницей: в чат, в браузер, копия, прежние версии, цвет, удалить. */
export const ArtifactMenu = ({ card, size = 'sm' }: ArtifactMenuProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const [dialog, setDialog] = useState<ArtifactDialog | null>(null)
  const { canSend, toChat, copyLink } = useToChat(card)

  const run = (act: () => void) => () => {
    popover.close()
    act()
  }
  const handleDelete = () => {
    setDialog(null)
    void artifactActions.remove([card.id])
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
              label={t('artifacts.menu.browser')}
              disabled={!card.link}
              onSelect={run(() => openLink(card.link ?? ''))}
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
            <div className={styles.color}>
              <span className={styles.label}>{t('artifacts.color')}</span>
              <PalettePicker
                value={paletteOf(card.palette)}
                onPick={(palette) => void artifactActions.setPalette(card.id, palette)}
              />
            </div>
            <MenuSeparator />
            <MenuItem
              icon={Trash2}
              danger
              label={t('artifacts.menu.delete')}
              onSelect={run(() => setDialog('delete'))}
            />
          </Menu>
        )}
      </Popover>
      {dialog === 'versions' && <VersionsModal card={card} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <ConfirmDialog
          open
          title={t('artifacts.delete.title')}
          subject={card.title}
          note={[
            t('artifacts.delete.space', { size: spaceLabel(card.size) }),
            card.link && t('artifacts.delete.link'),
            card.comments > 0 && t('artifacts.delete.comments'),
          ]
            .filter(Boolean)
            .join(' ')}
          cancelLabel={t('common.cancel')}
          confirmLabel={t('artifacts.menu.delete')}
          onClose={() => setDialog(null)}
          onConfirm={handleDelete}
        />
      )}
    </>
  )
}
