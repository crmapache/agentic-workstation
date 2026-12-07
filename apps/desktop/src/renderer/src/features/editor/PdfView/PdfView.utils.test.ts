import { it, expect, describe } from 'vitest'

import { PDF_ZOOM } from './PdfView.constants'
import { fitPdfScale, isCancelled } from './PdfView.utils'

const A4 = { width: 794, height: 1123 }

describe('fitPdfScale', () => {
  it('по ширине - страница во всю ширину места, целиком - по тесной стороне', () => {
    expect(fitPdfScale('page-width', A4, { width: 1588, height: 600 })).toBe(2)
    expect(fitPdfScale('page-fit', A4, { width: 1588, height: 1123 })).toBe(1)
  })

  it('в пределах шкалы', () => {
    expect(fitPdfScale('page-width', A4, { width: 10_000, height: 600 })).toBe(PDF_ZOOM.max)
    expect(fitPdfScale('page-fit', A4, { width: 100, height: 50 })).toBe(PDF_ZOOM.min)
  })

  it('спрятанный вид или страницы ещё нет - вписывать не во что', () => {
    expect(fitPdfScale('page-width', A4, { width: 0, height: 0 })).toBeNull()
    expect(fitPdfScale('page-fit', { width: 0, height: 0 }, { width: 800, height: 600 })).toBeNull()
  })
})

describe('isCancelled', () => {
  it('отмена разбора - не битый документ', () => {
    expect(isCancelled(Object.assign(new Error('x'), { name: 'AbortException' }))).toBe(true)
    expect(isCancelled(new Error('Worker was destroyed'))).toBe(true)
    expect(isCancelled(new Error('Invalid PDF structure.'))).toBe(false)
    expect(isCancelled('nope')).toBe(false)
  })
})
