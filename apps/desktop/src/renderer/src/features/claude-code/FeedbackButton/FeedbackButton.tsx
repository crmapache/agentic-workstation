import { MessageSquareText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'

import { useClaudeCodeStore } from '../claude-code.store'

/**
 * Облачко справа под полем, перед сердечком, как в ACC: открывает экран Feedback бокового
 * меню. Контурное, а не залитое: рядом с сердечком второй залитый значок читался бы парой
 * показаний, а не двумя разными делами. Прячется в Settings → Indicators.
 */
export const FeedbackButton = () => {
  const { t } = useTranslation()
  const openMenu = useClaudeCodeStore((store) => store.openMenu)

  return (
    <IconButton
      icon={MessageSquareText}
      size="sm"
      label={t('claudeCode.feedback.button')}
      tooltipPlacement="top"
      onClick={() => openMenu('feedback')}
    />
  )
}
