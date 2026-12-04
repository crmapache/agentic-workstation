import type { Size, ZoomAnchor, ScreenPoint } from './ImageView.types'

/**
 * Масштаб «вписать»: большая картинка уменьшается до места, маленькая остаётся своего размера
 * - растянутая иконка врала бы о том, какая она. Места или картинки ещё нет - свой размер.
 */
export const fitScale = (image: Size, room: Size): number =>
  image.width > 0 && image.height > 0 && room.width > 0 && room.height > 0
    ? Math.min(1, room.width / image.width, room.height / image.height)
    : 1

/**
 * Что держать на месте при смене масштаба: точку экрана (курсор, без него - середину места) и
 * долю картинки под ней. Картинка ещё не нарисована - держать нечего.
 */
export const anchorOf = (
  image: Element | null,
  scroll: Element | null,
  at: ScreenPoint | undefined,
): ZoomAnchor | null => {
  if (!image || !scroll) return null

  const box = image.getBoundingClientRect()
  const view = scroll.getBoundingClientRect()
  const x = at?.clientX ?? view.left + view.width / 2
  const y = at?.clientY ?? view.top + view.height / 2

  if (box.width <= 0 || box.height <= 0) return null

  return { x, y, partX: (x - box.left) / box.width, partY: (y - box.top) / box.height }
}
