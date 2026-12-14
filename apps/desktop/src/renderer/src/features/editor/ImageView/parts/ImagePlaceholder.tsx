import { ImageOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import type { ImagePlaceholderProps } from '../ImageView.types'
import { DocumentPlaceholder } from '../../CodeEditor/parts/DocumentPlaceholder'

/**
 * Вместо картинки - почему её нет. Общие случаи (файла нет, слишком большой, не прочитался) - заглушка
 * редактора теми же словами, что у кода; своё - только у файла, который не разжался в картинку.
 */
export const ImagePlaceholder = ({ problem }: ImagePlaceholderProps) => {
  const { t } = useTranslation()

  switch (problem.kind) {
    case 'missing':
    case 'tooLarge':
      return <DocumentPlaceholder status={problem} />
    case 'failed':
      return <DocumentPlaceholder status={{ kind: 'unreadable', reason: problem.reason }} />
    case 'notImage':
    case 'broken':
      return (
        <EmptyState
          icon={ImageOff}
          title={t('editor.image.brokenTitle')}
          description={t('editor.image.brokenText')}
        />
      )
  }
}
