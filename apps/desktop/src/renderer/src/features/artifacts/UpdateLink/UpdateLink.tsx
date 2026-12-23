import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import { artifactActions } from '../../../state/artifacts.queries'
import type { UpdateLinkProps } from './UpdateLink.types'

/**
 * Агент поправил открытую страницу (ADR 0279): гости видят прежнюю, пока человек не отпустит правку. Новые
 * файлы названы: в чужом комментарии могла быть просьба приложить лишнее.
 */
export const UpdateLink = ({ card }: UpdateLinkProps) => {
  const { t } = useTranslation()

  if (!card.behind) return null
  const { files } = card.behind

  return (
    <Notice
      tone="warning"
      role="note"
      detail={
        files.length > 0 ? t('artifacts.behind.files', { files: files.join(', ') }) : undefined
      }
      actions={
        <Button size="sm" variant="tinted" onClick={() => void artifactActions.updateLink(card.id)}>
          {t('artifacts.behind.update')}
        </Button>
      }>
      {t('artifacts.behind.text')}
    </Notice>
  )
}
