import { nativeImage } from 'electron'

import type { ImageAttachment } from '@shared/conversation'

import { THUMBNAIL_EDGE, THUMBNAIL_QUALITY } from './images.constants'

/**
 * Миниатюра картинки из её байтов: JPEG по длинной стороне THUMBNAIL_EDGE. Формат, который
 * Electron не читает, - пустая строка: окно рисует значок. Байтами её берёт и файл комментария
 * трекера для телефона (ADR 0236) - круг через base64 ему не нужен.
 */
export const thumbnailOfBytes = (bytes: Buffer): string => {
  try {
    const picture = nativeImage.createFromBuffer(bytes)

    if (picture.isEmpty()) return ''

    const { width, height } = picture.getSize()
    const scale = Math.min(1, THUMBNAIL_EDGE / Math.max(width, height))
    const small = picture.resize({
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
      quality: 'good',
    })

    return `data:image/jpeg;base64,${small.toJPEG(THUMBNAIL_QUALITY).toString('base64')}`
  } catch (error) {
    console.warn('[claude] миниатюра не получилась:', error)

    return ''
  }
}

/**
 * Миниатюра картинки сообщения для ленты. В ленту едет только она - картинка целиком весит
 * мегабайты и нужна, лишь когда её открыли.
 */
export const makeThumbnail = (image: ImageAttachment): string =>
  thumbnailOfBytes(Buffer.from(image.data, 'base64'))
