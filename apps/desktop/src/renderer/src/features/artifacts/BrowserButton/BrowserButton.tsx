import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useOpenInBrowser } from '../artifacts.hooks'
import type { BrowserButtonProps } from './BrowserButton.types'

/** Холст в браузере человека одним нажатием - с карточки в чате и с плитки полки. */
export const BrowserButton = ({ card }: BrowserButtonProps) => {
  const { t } = useTranslation()
  const openInBrowser = useOpenInBrowser(card)

  return (
    <IconButton
      size="sm"
      icon={ExternalLink}
      label={t('artifacts.browser.open')}
      onClick={openInBrowser}
    />
  )
}
