import { Expand, Shrink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { formatBytes } from '@agentic-workstation/feed-rules/file-size'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { IMAGE_ZOOM } from '../ImageView.constants'
import type { ImageToolbarProps } from '../ImageView.types'
import { ViewToolbar } from '../../ViewToolbar/ViewToolbar'

/**
 * Панель картинки: размер картинки и файла, масштаб, «вписать» и «свой размер» - общей
 * плавающей панелью вида (ViewToolbar).
 */
export const ImageToolbar = ({
  natural,
  bytes,
  zoom,
  scale,
  onZoom,
  onFit,
  onActualSize,
}: ImageToolbarProps) => {
  const { t } = useTranslation()
  const info = natural
    ? t('editor.image.info', {
        width: natural.width,
        height: natural.height,
        size: formatBytes(bytes),
      })
    : formatBytes(bytes)

  return (
    <ViewToolbar
      label={t('editor.image.toolbar')}
      info={info}
      scale={scale}
      canZoomOut={scale > IMAGE_ZOOM.min}
      canZoomIn={scale < IMAGE_ZOOM.max}
      onZoom={onZoom}>
      <IconButton
        icon={Shrink}
        size="sm"
        label={t('editor.image.fit')}
        active={zoom === 'fit'}
        tooltipPlacement="bottom"
        onClick={onFit}
      />
      <IconButton
        icon={Expand}
        size="sm"
        label={t('editor.image.actualSize')}
        active={zoom === 1}
        tooltipPlacement="bottom"
        onClick={onActualSize}
      />
    </ViewToolbar>
  )
}
