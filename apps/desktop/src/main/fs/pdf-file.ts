import type { FileVersion } from '@shared/fs'
import { opensAsPdf } from '@shared/pdf-file'
import type { ProjectPdfRead } from '@shared/pdf-file'

import type { BinaryKind, BinaryRead } from './binary-file'
import { fitsTab, readOutsideBinary, readProjectBinary } from './binary-file'
import { PDF_FILE_MAX_BYTES } from './pdf-file.constants'

/** PDF - по расширению, тем же правилом, по которому окно выбирает вид вкладки. */
const PDF: BinaryKind = {
  typeOf: (path) => (opensAsPdf(path) ? 'application/pdf' : null),
  limit: PDF_FILE_MAX_BYTES,
}

/**
 * Прочитанный файл - документом для окна: байты как есть (IPC везёт их без base64), чужой
 * вид - notPdf. Вид байтов - ровно по файлу: окно отдаёт их pdf.js, не копируя лишнего.
 */
const asPdf = (read: BinaryRead): ProjectPdfRead => {
  switch (read.kind) {
    case 'bytes': {
      const { bytes, size, version, realPath } = read

      return {
        kind: 'pdf',
        data: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        size,
        version,
        realPath,
      }
    }
    case 'wrongType':
      return { kind: 'notPdf' }
    default:
      return read
  }
}

/**
 * PDF проекта - для вкладки документа: только PDF по расширению настоящего файла и
 * названного, только внутри проекта и не больше потолка. known - версия, которую окно уже
 * держит: совпала - unchanged, байты не читаются.
 */
export const readPdfFile = async (
  rootPath: string,
  relativePath: string,
  known: FileVersion | null = null,
): Promise<ProjectPdfRead> => asPdf(await readProjectBinary(rootPath, relativePath, known, PDF))

/** PDF вне проекта - вкладкой по ссылке из ленты: путь проверяется заново, проверки те же. */
export const readOutsidePdfFile = async (
  path: string,
  known: FileVersion | null = null,
): Promise<ProjectPdfRead> => asPdf(await readOutsideBinary(path, known, PDF))

/** PDF вне проекта влезет во вкладку: обычный файл не больше потолка, иначе - системе. */
export const fitsPdfTab = (absolute: string): Promise<boolean> =>
  fitsTab(absolute, PDF_FILE_MAX_BYTES)
