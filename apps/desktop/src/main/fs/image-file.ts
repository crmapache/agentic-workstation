import { extname } from 'node:path'

import type { FileVersion } from '@shared/fs'
import { PREVIEW_IMAGE_TYPES } from '@shared/preview-images'
import type { ProjectImageRead } from '@shared/preview-images'

import type { BinaryKind, BinaryRead } from './binary-file'
import { fitsTab, readOutsideBinary, readProjectBinary } from './binary-file'
import { IMAGE_FILE_MAX_BYTES } from './image-file.constants'

/** Картинка - то, что Chromium рисует в <img>, по расширению; потолок свой. */
const IMAGE: BinaryKind = {
  typeOf: (path) => PREVIEW_IMAGE_TYPES.get(extname(path).slice(1).toLowerCase()) ?? null,
  limit: IMAGE_FILE_MAX_BYTES,
}

/** Прочитанный файл - картинкой для окна: байты - data URL, чужой вид - notImage. */
const asImage = (read: BinaryRead): ProjectImageRead => {
  switch (read.kind) {
    case 'bytes': {
      const { bytes, type, size, version, realPath } = read

      return {
        kind: 'image',
        data: `data:${type};base64,${bytes.toString('base64')}`,
        size,
        version,
        realPath,
      }
    }
    case 'wrongType':
      return { kind: 'notImage' }
    default:
      return read
  }
}

/**
 * Картинка проекта - для просмотра Markdown и вкладки картинки. Путь просмотру пишет файл
 * Markdown, то есть чужой текст из репозитория, поэтому читается только картинка (по
 * расширению настоящего файла и названного), только внутри проекта (и ссылка не уводит за
 * него) и не больше потолка. known - версия, которую окно уже держит: совпала - unchanged,
 * байты не читаются.
 */
export const readImageFile = async (
  rootPath: string,
  relativePath: string,
  known: FileVersion | null = null,
): Promise<ProjectImageRead> =>
  asImage(await readProjectBinary(rootPath, relativePath, known, IMAGE))

/**
 * Картинка вне проекта - вкладкой по ссылке из ленты (ADR 0027) или в просмотре Markdown,
 * который сам лежит вне проекта. Путь проверяется заново (outsidePath); дальше - те же
 * проверки, что у картинки проекта: только картинка и не больше потолка.
 */
export const readOutsideImageFile = async (
  path: string,
  known: FileVersion | null = null,
): Promise<ProjectImageRead> => asImage(await readOutsideBinary(path, known, IMAGE))

/**
 * Картинка вне проекта влезет во вкладку: обычный файл не больше потолка. Большую честнее
 * отдать её программе, чем показать «велика».
 */
export const fitsImageTab = (absolute: string): Promise<boolean> =>
  fitsTab(absolute, IMAGE_FILE_MAX_BYTES)
