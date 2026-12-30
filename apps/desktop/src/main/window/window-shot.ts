import type { BrowserWindow } from 'electron'

import type { ShotArea } from '@shared/ipc/artifacts.contract'

/** Модели больше не нужно: снимок с Retina вдвое шире того, что видно. */
const WIDTH_MAX = 1400
/** Мельче кнопки картинка ничего не скажет. */
const SIDE_MIN = 8

/** Прямоугольник внутри окна, целыми точками; null - в окно не попал ничем. */
export const areaInside = (
  area: ShotArea,
  [width, height]: readonly [number, number],
): ShotArea | null => {
  if (!Object.values(area).every(Number.isFinite)) return null
  const x = Math.max(0, Math.floor(area.x))
  const y = Math.max(0, Math.floor(area.y))
  const right = Math.min(width, Math.ceil(area.x + area.width))
  const bottom = Math.min(height, Math.ceil(area.y + area.height))

  return right - x >= SIDE_MIN && bottom - y >= SIDE_MIN
    ? { x, y, width: right - x, height: bottom - y }
    : null
}

/** Кусок своего окна картинкой: ровно то, что видит человек, вместе с наведённым и открытым. */
export const shotOf = async (
  window: BrowserWindow | null,
  area: ShotArea,
): Promise<string | null> => {
  if (!window) return null
  const [width = 0, height = 0] = window.getContentSize()
  const inside = areaInside(area, [width, height])
  if (!inside) return null
  const shot = await window.webContents.capturePage(inside)
  if (shot.isEmpty()) return null
  const image = shot.getSize().width > WIDTH_MAX ? shot.resize({ width: WIDTH_MAX }) : shot

  return image.toDataURL()
}
