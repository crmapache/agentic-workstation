import { useRef, useState, useEffect, useLayoutEffect } from 'react'
import { PasswordResponses } from 'pdfjs-dist'
import type { PDFPageView } from 'pdfjs-dist/web/pdf_viewer.mjs'

import { contentSize } from '../editor.utils'
import { openPdf, createPdfViewer, createPdfWorker } from '../pdf-setup'
import { zoomStep, wheelScale } from '../zoom.utils'
import { PDF_ZOOM, PINCH_DRAWING_DELAY_MS } from './PdfView.constants'
import type { PdfZoom, PdfStatus, PdfSession, PdfViewerHandle } from './PdfView.types'
import { fitPdfScale, isCancelled } from './PdfView.utils'

/** Масштаб, который надо поставить: доля - как есть, вписывание - по текущей странице. */
const scaleFor = ({ pdfViewer, container }: PdfViewerHandle, zoom: PdfZoom): number | null => {
  if (typeof zoom === 'number') return zoom

  const pageView = pdfViewer.getPageView(pdfViewer.currentPageNumber - 1) as PDFPageView | undefined

  if (!pageView) return null

  const page = { width: pageView.width / pageView.scale, height: pageView.height / pageView.scale }

  return fitPdfScale(zoom, page, contentSize(container))
}

/**
 * Поставить масштаб документа: долю - как есть, «по ширине» и «страница целиком» - по
 * текущей странице и месту без полей. Документа или места нет (вид спрятан) - ничего:
 * впишется по первому замеру. pdf.js после смены масштаба ставит край страницы к краю места;
 * документ, открытый с начала, остаётся с началом, и поле под панелью сверху не съедается.
 */
const applyZoom = (handle: PdfViewerHandle, zoom: PdfZoom) => {
  const { pdfViewer, container } = handle

  if (!pdfViewer.pdfDocument || pdfViewer.pagesCount === 0) return

  const scale = scaleFor(handle, zoom)
  const isAtStart = container.scrollTop <= 0

  if (scale === null) return

  pdfViewer.currentScale = scale
  if (isAtStart) container.scrollTop = 0
}

/**
 * Документ PDF в виде: просмотрщик pdf.js со своим воркером создаётся раз на вид и гаснет
 * вместе с ним; новые байты (файл поменялся) перечитываются в тот же просмотрщик, старый
 * документ гасится, когда новый уже показан, - без мигания и с той же прокруткой.
 */
export const usePdfDocument = (data: Uint8Array) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<HTMLDivElement>(null)
  const [handle, setHandle] = useState<PdfViewerHandle | null>(null)
  const [status, setStatus] = useState<PdfStatus>({ kind: 'loading' })

  useEffect(() => {
    const container = containerRef.current
    const viewer = viewerRef.current

    if (!container || !viewer) return

    const abort = new AbortController()
    const worker = createPdfWorker()
    const session: PdfSession = { task: null, restore: null }

    createPdfViewer(container, viewer, abort.signal).then(
      (parts) => {
        if (!abort.signal.aborted)
          setHandle({ ...parts, worker: worker.worker, container, session })
      },
      (error: unknown) => {
        if (abort.signal.aborted) return

        console.warn('[pdf] просмотрщик не загрузился:', error)
        setStatus({ kind: 'broken' })
      },
    )

    return () => {
      abort.abort()
      void session.task?.destroy()
      worker.destroy()
      setHandle(null)
    }
  }, [])

  useEffect(() => {
    if (!handle) return

    const { pdfViewer, linkService, worker, container, session } = handle
    const task = openPdf(data, worker)
    let isCurrent = true
    let attempt = 0

    // Пока pdf.js проверяет пароль, форма остаётся на месте: не подошёл - он спросит снова.
    task.onPassword = (update: (password: string) => void, reason: number) => {
      if (!isCurrent) return

      attempt += 1
      setStatus({
        kind: 'password',
        attempt,
        wrong: reason === PasswordResponses.INCORRECT_PASSWORD,
        submit: update,
      })
    }
    task.promise.then(
      (pdf) => {
        if (!isCurrent) return

        const previous = session.task

        session.restore = previous ? { top: container.scrollTop, left: container.scrollLeft } : null
        session.task = task
        pdfViewer.setDocument(pdf)
        linkService.setDocument(pdf)
        void previous?.destroy()
        setStatus({ kind: 'ready', pages: pdf.numPages })
      },
      (error: unknown) => {
        if (!isCurrent || isCancelled(error)) return

        console.warn('[pdf] документ не разобрался:', error)
        setStatus({ kind: 'broken' })
      },
    )

    return () => {
      isCurrent = false
      if (session.task !== task) void task.destroy()
    }
  }, [handle, data])

  return { containerRef, viewerRef, handle, status }
}

/**
 * Масштаб и страница документа: сначала по ширине места, дальше - кнопки, щипок тачпада и
 * колесо с ⌘ (Ctrl на Windows) к точке под курсором. «По ширине» и «страница целиком»
 * держатся при смене размера панели. Номер страницы - та, что сейчас на виду.
 */
export const usePdfZoom = (handle: PdfViewerHandle | null) => {
  const [zoom, setZoom] = useState<PdfZoom>('page-width')
  const [scale, setScale] = useState(1)
  const [page, setPage] = useState(1)
  const zoomRef = useRef(zoom)
  // Куда ведёт щипок: pdf.js округляет масштаб до сотых, и мелкие шаги щипка без своего
  // счёта тонули бы в округлении. Кнопки и вписывание счёт сбрасывают.
  const pinchTarget = useRef<number | null>(null)

  useLayoutEffect(() => {
    zoomRef.current = zoom
  }, [zoom])

  useEffect(() => {
    if (!handle) return

    const { eventBus, pdfViewer, container, session } = handle

    const handlePagesInit = () => {
      pinchTarget.current = null
      applyZoom(handle, zoomRef.current)
      if (session.restore) {
        container.scrollTop = session.restore.top
        container.scrollLeft = session.restore.left
        session.restore = null
      }
      setPage(pdfViewer.currentPageNumber)
    }

    const handleScaleChanging = ({ scale: next }: { scale: number }) => setScale(next)

    const handlePageChanging = ({ pageNumber }: { pageNumber: number }) => setPage(pageNumber)

    // Щипок тачпада приходит колесом с ctrlKey. Слушатель не пассивный: иначе не отменить
    // прокрутку, и вместе с масштабом ехал бы документ.
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return

      event.preventDefault()
      if (!pdfViewer.pdfDocument) return

      const next = wheelScale(pinchTarget.current ?? pdfViewer.currentScale, event.deltaY, PDF_ZOOM)

      pinchTarget.current = next
      pdfViewer.updateScale({
        scaleFactor: next / pdfViewer.currentScale,
        origin: [event.clientX, event.clientY],
        drawingDelay: PINCH_DRAWING_DELAY_MS,
      })
      setZoom(next)
    }

    // Панель изменила размер или вид показали снова: вписанный документ вписывается заново,
    // остальной - дорисовывает страницы, которые теперь на виду.
    const observer = new ResizeObserver(() => {
      if (container.clientWidth === 0) return
      if (typeof zoomRef.current === 'number') pdfViewer.update()
      else applyZoom(handle, zoomRef.current)
    })

    eventBus.on('pagesinit', handlePagesInit)
    eventBus.on('scalechanging', handleScaleChanging)
    eventBus.on('pagechanging', handlePageChanging)
    container.addEventListener('wheel', handleWheel, { passive: false })
    observer.observe(container)

    return () => {
      eventBus.off('pagesinit', handlePagesInit)
      eventBus.off('scalechanging', handleScaleChanging)
      eventBus.off('pagechanging', handlePageChanging)
      container.removeEventListener('wheel', handleWheel)
      observer.disconnect()
    }
  }, [handle])

  const fitTo = (next: Exclude<PdfZoom, number>) => {
    pinchTarget.current = null
    setZoom(next)
    if (handle) applyZoom(handle, next)
  }

  // Кнопки держат на месте середину места, как у картинки.
  const handleZoom = (direction: 1 | -1) => {
    if (!handle?.pdfViewer.pdfDocument) return

    const { pdfViewer, container } = handle
    const next = zoomStep(pdfViewer.currentScale, direction, PDF_ZOOM)
    const box = container.getBoundingClientRect()

    pinchTarget.current = null
    pdfViewer.updateScale({
      scaleFactor: next / pdfViewer.currentScale,
      origin: [box.left + box.width / 2, box.top + box.height / 2],
    })
    setZoom(next)
  }

  const handleFitWidth = () => fitTo('page-width')

  const handleFitPage = () => fitTo('page-fit')

  return { zoom, scale, page, handleZoom, handleFitWidth, handleFitPage }
}
