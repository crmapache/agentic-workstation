import { Share2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import type { ShareButtonProps } from './ShareButton.types'
import { SharePanel } from './parts/SharePanel'

/** Доступ к странице: на плитке - значком, на открытой странице и в чате - кнопкой. */
export const ShareButton = ({
  card,
  isCompact,
  size = 'md',
  variant = 'secondary',
}: ShareButtonProps) => {
  const { t } = useTranslation()
  const popover = usePopover()

  return (
    <>
      {isCompact ? (
        <IconButton
          {...popover.triggerProps}
          icon={Share2}
          label={t('artifacts.share.action')}
          size="sm"
        />
      ) : (
        <Button {...popover.triggerProps} size={size} variant={variant} icon={Share2}>
          {t('artifacts.share.action')}
        </Button>
      )}
      <Popover {...popover.popoverProps} width="md" placement="anchorEnd">
        {popover.isOpen && <SharePanel card={card} />}
      </Popover>
    </>
  )
}
