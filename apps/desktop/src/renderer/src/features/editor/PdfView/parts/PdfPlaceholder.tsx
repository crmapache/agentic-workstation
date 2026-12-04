import { FileX, FileMinus, FileWarning, FileQuestion } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import type { PdfPlaceholderProps } from '../PdfView.types'
import { formatSize } from '../../editor.utils'

/**
 * Вместо документа - почему его нет, теми же словами, что у кода и картинки: файла нет на
 * диске, слишком большой, не прочитался. Своё - только у файла, который pdf.js не разобрал.
 */
export const PdfPlaceholder = ({ problem }: PdfPlaceholderProps) => {
  const { t } = useTranslation()

  switch (problem.kind) {
    case 'missing':
      return (
        <EmptyState
          icon={FileMinus}
          title={t('editor.missingTitle')}
          description={t('editor.missingText')}
        />
      )
    case 'tooLarge':
      return (
        <EmptyState
          icon={FileWarning}
          title={t('editor.tooLargeTitle')}
          description={t('editor.tooLargeText', {
            size: formatSize(problem.size),
            limit: formatSize(problem.limit),
          })}
        />
      )
    case 'failed':
      return (
        <EmptyState
          icon={FileQuestion}
          title={t('editor.unreadableTitle')}
          description={t(`editor.unreadableText.${problem.reason}`)}
        />
      )
    case 'notPdf':
    case 'broken':
      return (
        <EmptyState
          icon={FileX}
          title={t('editor.pdf.brokenTitle')}
          description={t('editor.pdf.brokenText')}
        />
      )
  }
}
