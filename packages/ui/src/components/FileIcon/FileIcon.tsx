import clsx from 'clsx'

import styles from './FileIcon.module.scss'
import type { FileIconProps } from './FileIcon.types'
import { renderFileIcon, resolveFileIcon } from './FileIcon.utils'

/**
 * Цветная иконка типа файла или папки, как в редакторах: по ней сразу видно, что это
 * за файл. Набор Catppuccin, тона - нашей палитры (--color-file-icon-*). Декоративная:
 * рядом всегда есть имя текстом. В цветной плашке - tone="inherit": тип читается по форме,
 * цвет - плашки.
 */
export const FileIcon = ({
  path,
  kind,
  expanded = false,
  size = 'md',
  tone = 'type',
}: FileIconProps) => {
  const icon = resolveFileIcon(path, kind, expanded)
  const { viewBox, content } = renderFileIcon(icon)

  return (
    // eslint-disable-next-line no-restricted-syntax -- иконки типов файлов - картинки набора Catppuccin, в lucide их нет
    <svg
      aria-hidden
      // Имя значка набора: по нему замер выравнивания узнаёт папки с бейджем (.ui-align.json).
      data-icon={icon}
      className={clsx(styles.fileIcon, styles[size], tone === 'inherit' && styles.inherit)}
      viewBox={viewBox}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round">
      {content}
    </svg>
  )
}
