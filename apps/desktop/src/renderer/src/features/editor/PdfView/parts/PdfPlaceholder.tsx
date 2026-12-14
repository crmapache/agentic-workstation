import { FileX } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import type { PdfPlaceholderProps } from '../PdfView.types'
import { DocumentPlaceholder } from '../../CodeEditor/parts/DocumentPlaceholder'

/**
 * Вместо документа - почему его нет. Общие случаи (файла нет, слишком большой, не прочитался) -
 * заглушка редактора теми же словами, что у кода и картинки; своё - только у файла, который pdf.js
 * не разобрал.
 */
export const PdfPlaceholder = ({ problem }: PdfPlaceholderProps) => {
  const { t } = useTranslation()

  switch (problem.kind) {
    case 'missing':
    case 'tooLarge':
      return <DocumentPlaceholder status={problem} />
    case 'failed':
      return <DocumentPlaceholder status={{ kind: 'unreadable', reason: problem.reason }} />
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
