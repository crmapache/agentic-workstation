import { Link, MessageSquarePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSubmenu } from '@agentic-workstation/ui/MenuSubmenu'

import type { NoticeMenuItemsProps } from '../NoticeMenu.types'
import { PROVIDER_ICONS, PROVIDER_LABEL_KEYS } from '../../../../lib/provider-panels.constants'

/**
 * Пункты меню уведомления. Чат - сразу к провайдеру, чья панель открыта, и пункт его называет; закрыта
 * - меню сбоку с выбором (ADR 0271).
 */
export const NoticeMenuItems = ({
  targets,
  opened,
  canStart,
  startChat,
  copyLink,
  onClose,
}: NoticeMenuItemsProps) => {
  const { t } = useTranslation()

  const run = (act: () => void) => () => {
    onClose()
    act()
  }

  return (
    <Menu label={t('inbox.actions.more')} autoFocus>
      {opened ? (
        <MenuItem
          icon={MessageSquarePlus}
          label={t('inbox.actions.newChatIn', { provider: t(PROVIDER_LABEL_KEYS[opened]) })}
          onSelect={run(() => startChat(opened))}
        />
      ) : (
        <MenuSubmenu
          icon={MessageSquarePlus}
          label={t('inbox.actions.newChat')}
          menuLabel={t('inbox.actions.newChatWith')}
          disabled={!canStart}>
          {targets.map(({ provider, missing }) => (
            <MenuItem
              key={provider}
              icon={PROVIDER_ICONS[provider]}
              label={t(PROVIDER_LABEL_KEYS[provider])}
              description={missing ? t('common.notInstalled') : undefined}
              disabled={missing}
              onSelect={run(() => startChat(provider))}
            />
          ))}
        </MenuSubmenu>
      )}
      <MenuItem icon={Link} label={t('inbox.actions.copyLink')} onSelect={run(copyLink)} />
    </Menu>
  )
}
