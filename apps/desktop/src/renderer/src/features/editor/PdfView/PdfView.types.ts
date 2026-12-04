import type { PDFWorker, PDFDocumentLoadingTask } from 'pdfjs-dist'

import type { PdfFile } from '../pdf-file.queries'
import type { PdfViewerParts } from '../pdf-setup'

export type PdfViewProps = {
  projectId: string
  /** Документ вкладки: путь от корня проекта или абсолютный (вне проекта). */
  path: string
}

/** Ширина и высота в пикселях CSS. */
export type Size = { width: number; height: number }

/** Масштаб документа: страница по ширине места, страница целиком или доля настоящего размера. */
export type PdfZoom = 'page-width' | 'page-fit' | number

/**
 * Как идёт разбор документа: разбирается, показан (страниц столько-то), просит пароль или не
 * разобрался - файл не PDF или повреждён. У пароля attempt - номер просьбы: каждая следующая
 * (введённый не подошёл, wrong) - с пустым полем.
 */
export type PdfStatus =
  | { kind: 'loading' }
  | { kind: 'ready'; pages: number }
  | { kind: 'password'; attempt: number; wrong: boolean; submit: (password: string) => void }
  | { kind: 'broken' }

/** Почему вместо документа - слова: чтение не удалось или pdf.js его не разобрал. */
export type PdfProblem = Exclude<PdfFile, { kind: 'pdf' }> | { kind: 'broken' }

export type PdfDocumentProps = {
  /** Байты файла - их разбирает pdf.js; новые байты - тот же вид перечитывает документ. */
  data: Uint8Array
  /** Размер файла в байтах - в строке сведений. */
  bytes: number
}

export type PdfToolbarProps = {
  page: number
  pages: number
  bytes: number
  zoom: PdfZoom
  /** Масштаб сейчас: у «по ширине» и «страница целиком» - посчитанный. */
  scale: number
  onZoom: (direction: 1 | -1) => void
  onFitWidth: () => void
  onFitPage: () => void
}

export type PdfPlaceholderProps = { problem: PdfProblem }

export type PdfPasswordProps = {
  /** Введённый пароль не подошёл - сказать под полем. */
  wrong: boolean
  onSubmit: (password: string) => void
}

/**
 * Что вид держит между перечитываниями: задача показанного документа (гасится, когда её
 * сменит новая) и прокрутка, которую новой версии файла вернуть после разметки страниц.
 */
export type PdfSession = {
  task: PDFDocumentLoadingTask | null
  restore: { top: number; left: number } | null
}

/** Просмотрщик вида: части pdf.js, воркер вкладки, контейнер прокрутки и сессия. */
export type PdfViewerHandle = PdfViewerParts & {
  worker: PDFWorker
  container: HTMLDivElement
  session: PdfSession
}
