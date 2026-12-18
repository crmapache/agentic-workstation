import { nativeImage } from 'electron'

import type { PictureView } from '@shared/message-draft'

import { PREVIEW_EDGE, RAW_MAX_BYTES, FIT_ABOVE_BYTES, PREVIEW_QUALITY } from './images.constants'
import { fittedSize } from './picture-fit'

/** Байты картинки и её тип для data URL. */
export type PictureBytes = { bytes: Buffer; type: string }

const dataUrl = ({ bytes, type }: PictureBytes) => `data:${type};base64,${bytes.toString('base64')}`

/**
 * Картинка для окна. Целиком - как есть; превью большой - уменьшенная копия (PNG держит
 * прозрачность, остальное - JPEG), но с размером самой картинки: подпись под превью
 * говорит о ней, а не о копии. Чего Electron не разжимает - целиком до потолка. Одно правило на
 * картинки сообщений и файлы комментариев трекера (ADR 0236).
 */
export const pictureView = (picture: PictureBytes, whole: boolean): PictureView | null => {
  if (picture.type === 'image/svg+xml') return { data: dataUrl(picture), width: 0, height: 0 }

  const image = nativeImage.createFromBuffer(picture.bytes)

  if (image.isEmpty()) {
    return picture.bytes.length <= RAW_MAX_BYTES
      ? { data: dataUrl(picture), width: 0, height: 0 }
      : null
  }

  const { width, height } = image.getSize()

  if (whole || picture.bytes.length <= FIT_ABOVE_BYTES) {
    return { data: dataUrl(picture), width, height }
  }

  const small = image.resize({ ...fittedSize(width, height, PREVIEW_EDGE), quality: 'best' })
  const copy =
    picture.type === 'image/png'
      ? { bytes: small.toPNG(), type: 'image/png' }
      : { bytes: small.toJPEG(PREVIEW_QUALITY), type: 'image/jpeg' }

  return { data: dataUrl(copy), width, height }
}
