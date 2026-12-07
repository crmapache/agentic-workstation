import { useCloseWhenGone, useWatchOutsideFile } from '../file-view.hooks'
import { usePdfFile } from '../pdf-file.queries'
import type { PdfViewProps } from './PdfView.types'
import { PdfDocument } from './parts/PdfDocument'
import { PdfPlaceholder } from './parts/PdfPlaceholder'

/**
 * Вкладка документа PDF (ADR 0161) - сами страницы, а не «не текст»: файл проекта или вне
 * проекта. Текст на страницах выделяется и копируется, ссылки работают. Перечитывается, когда
 * файл меняется на диске; нет его - почему.
 */
export const PdfView = ({ projectId, path }: PdfViewProps) => {
  const { data } = usePdfFile(projectId, path)

  useWatchOutsideFile('pdf', projectId, path)
  useCloseWhenGone(projectId, path, data, 'pdf')

  if (!data) return null
  if (data.kind !== 'pdf') return <PdfPlaceholder problem={data} />

  return <PdfDocument data={data.data} bytes={data.size} />
}
