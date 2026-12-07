import { clampScale } from '../zoom.utils'
import { PDF_ZOOM } from './PdfView.constants'
import type { Size, PdfZoom } from './PdfView.types'

/**
 * Масштаб «по ширине» или «страница целиком»: страница (её размер при 100%) в место без полей,
 * в пределах шкалы. null - места нет (вид спрятан) или страница ещё не известна: вписывать
 * не во что, масштаб остаётся прежним до первого замера.
 */
export const fitPdfScale = (
  mode: Exclude<PdfZoom, number>,
  page: Size,
  room: Size,
): number | null => {
  if (page.width <= 0 || page.height <= 0 || room.width <= 0 || room.height <= 0) return null

  const byWidth = room.width / page.width
  const scale = mode === 'page-width' ? byWidth : Math.min(byWidth, room.height / page.height)

  return clampScale(scale, PDF_ZOOM)
}

/** Ошибка pdf.js - это отмена (вид ушёл, пришёл новый файл), а не битый документ. */
export const isCancelled = (error: unknown): boolean =>
  error instanceof Error &&
  (error.name === 'AbortException' || /destroyed|cancelled|aborted/i.test(error.message))
