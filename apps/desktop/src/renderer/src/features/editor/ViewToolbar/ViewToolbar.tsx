import { ZoomIn, ZoomOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { ToolbarSeparator } from '@agentic-workstation/ui/ToolbarSeparator'

import { zoomPercent } from '../zoom.utils'
import styles from './ViewToolbar.module.scss'
import type { ViewToolbarProps } from './ViewToolbar.types'

/**
 * Плавающая панель вида файла в правом верхнем углу, как у вида Markdown: сведения, масштаб
 * «мельче / % / крупнее» и кнопки самого вида. Общая у картинки и PDF. Приглушена, чтобы не
 * закрывать содержимое, под курсором - в полную силу.
 */
export const ViewToolbar = ({
  label,
  info,
  scale,
  canZoomOut,
  canZoomIn,
  onZoom,
  children,
}: ViewToolbarProps) => {
  const { t } = useTranslation()

  const handleZoomOut = () => onZoom(-1)

  const handleZoomIn = () => onZoom(1)

  return (
    <div role="toolbar" aria-label={label} className={styles.toolbar}>
      <span className={styles.info}>{info}</span>
      <ToolbarSeparator />
      <IconButton
        icon={ZoomOut}
        size="sm"
        label={t('editor.view.zoomOut')}
        disabled={!canZoomOut}
        tooltipPlacement="bottom"
        onClick={handleZoomOut}
      />
      <span className={styles.percent} aria-live="polite">
        {zoomPercent(scale)}
      </span>
      <IconButton
        icon={ZoomIn}
        size="sm"
        label={t('editor.view.zoomIn')}
        disabled={!canZoomIn}
        tooltipPlacement="bottom"
        onClick={handleZoomIn}
      />
      <ToolbarSeparator />
      {children}
    </div>
  )
}
