import clsx from 'clsx'

import { usePdfZoom, usePdfDocument } from '../PdfView.hooks'
import styles from '../PdfView.module.scss'
import type { PdfDocumentProps } from '../PdfView.types'
import { PdfPassword } from './PdfPassword'
import { PdfPlaceholder } from './PdfPlaceholder'
import { PdfToolbar } from './PdfToolbar'

/**
 * Страницы документа лентой со своей прокруткой и панель масштаба над ними. Контейнер
 * просмотрщика живёт всё время вида: пока документ разбирается, просит пароль или не
 * разобрался, он спрятан, а поверх - то, что нужно человеку.
 */
export const PdfDocument = ({ data, bytes }: PdfDocumentProps) => {
  const { containerRef, viewerRef, handle, status } = usePdfDocument(data)
  const { zoom, scale, page, handleZoom, handleFitWidth, handleFitPage } = usePdfZoom(handle)

  return (
    <div className={styles.canvas}>
      <div
        ref={containerRef}
        className={clsx(styles.scroll, status.kind !== 'ready' && styles.waiting)}>
        {/* Класс pdfViewer - разметка pdf.js: по нему его стили ставят страницы и слои текста. */}
        <div ref={viewerRef} className="pdfViewer" />
      </div>
      {status.kind === 'ready' && (
        <PdfToolbar
          page={page}
          pages={status.pages}
          bytes={bytes}
          zoom={zoom}
          scale={scale}
          onZoom={handleZoom}
          onFitWidth={handleFitWidth}
          onFitPage={handleFitPage}
        />
      )}
      {status.kind === 'password' && (
        <div className={styles.cover}>
          <PdfPassword key={status.attempt} wrong={status.wrong} onSubmit={status.submit} />
        </div>
      )}
      {status.kind === 'broken' && (
        <div className={styles.cover}>
          <PdfPlaceholder problem={status} />
        </div>
      )}
    </div>
  )
}
