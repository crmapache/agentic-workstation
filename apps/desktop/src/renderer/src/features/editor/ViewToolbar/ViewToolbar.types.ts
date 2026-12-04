import type { ReactNode } from 'react'

export type ViewToolbarProps = {
  /** Что за панель - для скринридера: «Image view», «PDF view». */
  label: string
  /** Сведения слева: размер картинки и файла, страница документа. */
  info: string
  /** Масштаб сейчас - процентами между «мельче» и «крупнее». */
  scale: number
  canZoomOut: boolean
  canZoomIn: boolean
  onZoom: (direction: 1 | -1) => void
  /** Свои кнопки вида после масштаба: «вписать», «свой размер», «по ширине». */
  children: ReactNode
}
