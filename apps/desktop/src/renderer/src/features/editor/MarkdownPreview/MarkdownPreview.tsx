import { useMemo } from 'react'

import { htmlToElements } from '../markdown-dom.utils'
import { markdownToHtml } from '../markdown-html.utils'
import { webImageUrls } from '../markdown-links.utils'
import { PreviewContextMenu } from '../PreviewContextMenu/PreviewContextMenu'
import { usePreviewContextMenu } from '../PreviewContextMenu/PreviewContextMenu.hooks'
import { useDocumentText, usePreviewRenderers } from './MarkdownPreview.hooks'
import styles from './MarkdownPreview.module.scss'
import type { MarkdownPreviewProps } from './MarkdownPreview.types'
import { WebImagesNotice } from './parts/WebImagesNotice'

/**
 * Просмотр файла Markdown, как на GitHub: GFM, HTML из файла по списку GitHub, блоки кода
 * с подсветкой, картинки проекта (и с сайтов - по разрешению), ссылки на файлы и
 * заголовки. Текст - из модели редактора, перерисовка - вслед за набором. Прокрутку с
 * кодом сводит редактор (markdown-scroll.hooks.ts) - по меткам строк в листе; по ним же меню
 * правой кнопки (PreviewContextMenu) находит строки исходника под выделением.
 */
export const MarkdownPreview = ({ projectId, path, ref }: MarkdownPreviewProps) => {
  const text = useDocumentText(projectId, path)
  const renderers = usePreviewRenderers(projectId, path)
  const preview = useMemo(() => htmlToElements(markdownToHtml(text), renderers), [text, renderers])
  const webImages = useMemo(() => webImageUrls(preview.images, path), [preview.images, path])
  const { target, frameRef, sheetRef, handleContextMenu, close, sourceLines } =
    usePreviewContextMenu(projectId, path)

  return (
    <div ref={frameRef} className={styles.markdownPreview}>
      <WebImagesNotice projectId={projectId} path={path} urls={webImages} />
      <div
        ref={ref}
        className={styles.scroll}
        data-preview-scroll
        onContextMenu={handleContextMenu}>
        <article ref={sheetRef} className={styles.preview}>
          {preview.content}
        </article>
      </div>
      <PreviewContextMenu
        owner={{ projectId, path }}
        target={target}
        sheetRef={sheetRef}
        sourceLines={sourceLines}
        onClose={close}
      />
    </div>
  )
}
