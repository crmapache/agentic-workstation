import 'pdfjs-dist/web/pdf_viewer.css'

import { PDFWorker, getDocument, AnnotationMode, AnnotationEditorType } from 'pdfjs-dist'
import type { PDFDocumentLoadingTask } from 'pdfjs-dist'
import PdfJsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker'

import { PDFJS_ASSET_DIRS, PDFJS_ASSETS_FOLDER } from '@shared/pdfjs-assets'

import './pdf-viewer.css'

/**
 * pdf.js для вкладки PDF (ADR 0161). Модуль грузится вместе с видом, к первому открытому PDF,
 * как Monaco к первому файлу. Просмотрщик pdf.js читает библиотеку из globalThis.pdfjsLib,
 * который ставит pdf.mjs при загрузке: поэтому он подгружается после неё, а не статическим
 * импортом - их порядок меняет сортировщик импортов.
 */
const viewerModule = import('pdfjs-dist/web/pdf_viewer.mjs')

/** Адрес папки ресурсов pdf.js от index.html окна: в dev - http, в приложении - file://. */
const assetsUrl = (folder: string): string =>
  new URL(`${PDFJS_ASSETS_FOLDER}/${folder}/`, document.baseURI).href

/** Свой воркер вкладки: разбирает документ вне окна, гаснет вместе с видом. */
export type PdfWorkerHandle = { worker: PDFWorker; destroy: () => void }

/**
 * Воркер pdf.js на вкладку, а не общий на окно: закрыли PDF - воркер погашен и память его
 * кучи вернулась системе. Порт создаёт Vite (?worker), как воркер Monaco: так он грузится и из
 * file:// собранного приложения.
 */
export const createPdfWorker = (): PdfWorkerHandle => {
  const port = new PdfJsWorker()
  // create, а не конструктор: у конструктора в типах pdf.js порт ошибочно объявлен null.
  const worker = PDFWorker.create({ port })

  return {
    worker,
    destroy: () => {
      void worker.destroy()
      port.terminate()
    },
  }
}

/**
 * Начать разбор документа. Байты - копией: pdf.js забирает буфер себе в воркер, а в кэше
 * запроса он должен остаться целым. Ресурсы грузит окно (useWorkerFetch: false): воркер в
 * приложении живёт на file://, а fetch эту схему не берёт. Скрипты документа не исполняются:
 * у pdf.js они выключены, пока их не включить.
 */
export const openPdf = (data: Uint8Array, worker: PDFWorker): PDFDocumentLoadingTask =>
  getDocument({
    data: data.slice(),
    worker,
    cMapUrl: assetsUrl(PDFJS_ASSET_DIRS.cMapUrl),
    standardFontDataUrl: assetsUrl(PDFJS_ASSET_DIRS.standardFontDataUrl),
    wasmUrl: assetsUrl(PDFJS_ASSET_DIRS.wasmUrl),
    iccUrl: assetsUrl(PDFJS_ASSET_DIRS.iccUrl),
    useWorkerFetch: false,
  })

/**
 * Просмотрщик pdf.js в готовом контейнере: страницы по ленте, только видимые рисуются,
 * выделяемый текст поверх холста, ссылки документа. Ссылки наружу открываются новым окном -
 * его перехватывает главный процесс и отдаёт браузеру; внутренние ведут по документу. Формы
 * и правка пометок выключены: вкладка показывает документ, а не меняет его. abortSignal
 * снимает слушатели просмотрщика, когда вид уходит.
 */
export const createPdfViewer = async (
  container: HTMLDivElement,
  viewer: HTMLDivElement,
  abortSignal: AbortSignal,
) => {
  const { EventBus, LinkTarget, PDFViewer, PDFLinkService } = await viewerModule

  // Вид ушёл, пока грузился модуль: просмотрщик с отменённым сигналом своих слушателей уже не
  // снял бы - наблюдатель размера остался бы на контейнере.
  abortSignal.throwIfAborted()

  const eventBus = new EventBus()
  const linkService = new PDFLinkService({
    eventBus,
    externalLinkTarget: LinkTarget.BLANK,
    externalLinkRel: 'noopener noreferrer nofollow',
  })
  // abortSignal просмотрщик берёт, но в его типах этого поля нет.
  const options: ConstructorParameters<typeof PDFViewer>[0] & { abortSignal: AbortSignal } = {
    container,
    viewer,
    eventBus,
    linkService,
    abortSignal,
    removePageBorders: true,
    annotationMode: AnnotationMode.ENABLE,
    annotationEditorMode: AnnotationEditorType.DISABLE,
  }
  const pdfViewer = new PDFViewer(options)

  linkService.setViewer(pdfViewer)

  return { eventBus, linkService, pdfViewer }
}

/** Просмотрщик вкладки: шина событий, ссылки и сам просмотрщик pdf.js. */
export type PdfViewerParts = Awaited<ReturnType<typeof createPdfViewer>>
