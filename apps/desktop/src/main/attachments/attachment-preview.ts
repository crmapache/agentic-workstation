import { nativeImage } from 'electron'

import { PREVIEW_QUALITY } from '../agents/images/images.constants'
import { fittedSize, pictureType } from '../agents/images/picture-fit'

/** Картинка для проверяющего - читаемая страница; для карточки в ленте - вдвое мельче. */
const PAGE_EDGE = 1400
const CARD_EDGE = 640

/** Картинки файла: page - JPEG первой страницы проверяющему, card - адрес data: для карточки. */
export type FilePreview = { page: Buffer; card: string }

/**
 * Первая страница документа или сама картинка (ADR 0302). Документ рисует система - Quick Look на
 * маке, проводник на Windows: так же, как человек увидел бы его в папке. Нарисовать нечем - null.
 */
export const previewOf = async (path: string): Promise<FilePreview | null> => {
  try {
    const picture = pictureType(path)
      ? nativeImage.createFromPath(path)
      : await nativeImage.createThumbnailFromPath(path, { width: PAGE_EDGE, height: PAGE_EDGE })

    if (picture.isEmpty()) return null

    const { width, height } = picture.getSize()
    const page = picture.resize({ ...fittedSize(width, height, PAGE_EDGE), quality: 'best' })
    const card = picture.resize({ ...fittedSize(width, height, CARD_EDGE), quality: 'best' })

    return {
      page: page.toJPEG(PREVIEW_QUALITY),
      card: `data:image/jpeg;base64,${card.toJPEG(PREVIEW_QUALITY).toString('base64')}`,
    }
  } catch {
    // Системе нечем показать такой файл (архив, лог): карточка обойдётся значком.
    return null
  }
}
