import { Maximize, MoveHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { formatBytes } from '@agentic-workstation/feed-rules/file-size'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { PDF_ZOOM } from '../PdfView.constants'
import type { PdfToolbarProps } from '../PdfView.types'
import { ViewToolbar } from '../../ViewToolbar/ViewToolbar'

/**
 * Панель документа: страница на виду из скольких и размер файла, масштаб, «по ширине» и
 * «страница целиком» - общей плавающей панелью вида (ViewToolbar).
 */
export const PdfToolbar = ({
  page,
  pages,
  bytes,
  zoom,
  scale,
  onZoom,
  onFitWidth,
  onFitPage,
}: PdfToolbarProps) => {
  const { t } = useTranslation()

  return (
    <ViewToolbar
      label={t('editor.pdf.toolbar')}
      info={t('editor.pdf.info', { page, pages, size: formatBytes(bytes) })}
      scale={scale}
      canZoomOut={scale > PDF_ZOOM.min}
      canZoomIn={scale < PDF_ZOOM.max}
      onZoom={onZoom}>
      <IconButton
        icon={MoveHorizontal}
        size="sm"
        label={t('editor.pdf.fitWidth')}
        active={zoom === 'page-width'}
        tooltipPlacement="bottom"
        onClick={onFitWidth}
      />
      <IconButton
        icon={Maximize}
        size="sm"
        label={t('editor.pdf.fitPage')}
        active={zoom === 'page-fit'}
        tooltipPlacement="bottom"
        onClick={onFitPage}
      />
    </ViewToolbar>
  )
}
