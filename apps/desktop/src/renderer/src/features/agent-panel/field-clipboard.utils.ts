import type { DraftChip, DraftToken, AttachmentPath } from '@shared/message-draft'
import { isPastedImage } from '@shared/message-draft'

import { kindOfPath } from './message-replay.utils'

/** Чип по описанию пути из главного процесса: файл, картинка (файлом) или папка. */
export const chipOfPath = ({ path, kind }: AttachmentPath): DraftChip => ({ kind, value: path })

/** Чип пути из дерева: папка кончается «/», картинка - по расширению (как «@» и реплей). */
export const chipOfProjectPath = (path: string): DraftChip => ({
  kind: kindOfPath(path),
  value: path,
})

/**
 * Есть ли в кусках из буфера вставленная картинка без байтов - из копии отправленного сообщения:
 * её байты надо достать, а без них она ушла бы модели подписью, за которой ничего нет.
 */
export const missesPictures = (tokens: readonly DraftToken[]): boolean =>
  tokens.some((token) => token.kind === 'chip' && isPastedImage(token.chip) && !token.chip.data)
