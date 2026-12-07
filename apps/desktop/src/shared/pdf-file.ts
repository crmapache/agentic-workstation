import { extensionOf } from './file-extension'
import type { FileFailure, FileVersion } from './fs'

/**
 * Файл, который вкладка редактора показывает документом PDF, а не кодом: по расширению. Одно
 * правило на окно и главный процесс: по нему вкладка выбирает вид, главный процесс читает
 * только такие файлы, а ссылка на PDF вне проекта открывается вкладкой, а не своей программой.
 */
export const opensAsPdf = (path: string): boolean => extensionOf(path) === 'pdf'

/**
 * PDF из файла - для вкладки документа. pdf - байты файла как есть (их разбирает pdf.js в
 * окне), размер, версия (окно присылает её следующим чтением, и тот же файл отвечает
 * unchanged, не пересылая байты) и настоящий путь от корня, если файл - ссылка внутри
 * проекта: по нему окно видит его правку. Остальное - почему документа нет.
 */
export type ProjectPdfRead =
  | { kind: 'pdf'; data: Uint8Array; size: number; version: FileVersion; realPath: string | null }
  | { kind: 'unchanged' }
  | { kind: 'missing' }
  | { kind: 'notPdf' }
  | { kind: 'tooLarge'; size: number; limit: number }
  | { kind: 'failed'; reason: FileFailure }
