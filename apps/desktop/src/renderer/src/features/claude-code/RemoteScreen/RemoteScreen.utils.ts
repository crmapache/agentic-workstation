import qrcode from 'qrcode-generator'

import { QR_CELL, QR_MARGIN } from './RemoteScreen.constants'

/**
 * QR кода пары картинкой (SVG в data URL): вектор не размывается при любом масштабе
 * окна, а белая тихая зона - часть самой картинки. Уровень M переживает блик и шум
 * камеры, не делая код заметно плотнее.
 */
export const qrDataUrl = (value: string): string => {
  const code = qrcode(0, 'M')

  code.addData(value)
  code.make()

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    code.createSvgTag({ cellSize: QR_CELL, margin: QR_MARGIN }),
  )}`
}

/** Сколько код ещё чего-то стоит: секунды или минуты, вверх, как ACC. */
export const timeLeft = (expiresAt: number, now: number): { unit: 'min' | 's'; count: number } => {
  const seconds = Math.max(0, Math.round((expiresAt - now) / 1000))

  return seconds > 60
    ? { unit: 'min', count: Math.ceil(seconds / 60) }
    : { unit: 's', count: seconds }
}
