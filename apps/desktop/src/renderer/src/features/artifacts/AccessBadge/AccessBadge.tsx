import { Lock, Clock, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'

import type { AccessBadgeProps } from './AccessBadge.types'

/**
 * Кто видит страницу. Место кончилось - важнее: пока она только на этом компьютере; у гостей прежняя
 * версия - тоже важнее, чем «открыта».
 */
export const AccessBadge = ({ card }: AccessBadgeProps) => {
  const { t } = useTranslation()

  if (card.waiting) {
    return (
      <Badge variant="soft" size="xs" tone="warning" icon={Clock}>
        {t('artifacts.access.waiting')}
      </Badge>
    )
  }
  if (card.behind) {
    return (
      <Badge variant="soft" size="xs" tone="warning" icon={Globe}>
        {t('artifacts.access.behind')}
      </Badge>
    )
  }
  const isPublic = card.access === 'public'

  return (
    <Badge
      variant="soft"
      size="xs"
      tone={isPublic ? 'success' : 'neutral'}
      icon={isPublic ? Globe : Lock}>
      {t(isPublic ? 'artifacts.access.public' : 'artifacts.access.private')}
    </Badge>
  )
}
