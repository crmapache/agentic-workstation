import { opensAsPdf } from '@shared/pdf-file'
import { opensAsImage } from '@shared/preview-images'

import { tabTarget } from '../../../state/editor-tabs.utils'

/** Файл вкладки идёт в редактор кода: всё, что не картинка и не PDF. */
export const opensAsCode = (path: string): boolean => !opensAsImage(path) && !opensAsPdf(path)

/**
 * Какой вид середины показывает вкладка: файл - редактором кода, картинкой или документом PDF
 * (по расширению), разница и история - своими.
 */
export const shownView = (key: string): 'file' | 'image' | 'pdf' | 'diff' | 'history' => {
  const target = tabTarget(key)

  if (target.kind !== 'file') return target.kind
  if (opensAsImage(target.path)) return 'image'

  return opensAsPdf(target.path) ? 'pdf' : 'file'
}
