import { nativeImage } from 'electron'

import { jpegWidth } from '@agentic-workstation/live-view/jpeg-width'

/** До какой ширины ужать, с каким качеством и какой кадр уже достаточно лёгкий. */
export type ShrinkGoal = { width: number; quality: number; lightBytes?: number }

/**
 * Кадр под смотрящего. Источник снимает по самому широкому из них: окошко открыто крупно - и телефону, и
 * записи пришли бы такие же большие кадры. Кадр по размеру едет как есть: пересжатие стоит времени
 * главного процесса. Не разобрался - как был.
 */
export const shrinkPicture = (
  jpeg: Uint8Array,
  { width, quality, lightBytes = Infinity }: ShrinkGoal,
): Uint8Array => {
  const isWide = jpegWidth(jpeg) > width

  if (!isWide && jpeg.length <= lightBytes) return jpeg

  const image = nativeImage.createFromBuffer(Buffer.from(jpeg))

  if (image.isEmpty()) return jpeg

  return (isWide ? image.resize({ width, quality: 'good' }) : image).toJPEG(quality)
}
