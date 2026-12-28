import type { AttachmentStatus } from '@shared/attachments'

export type CheckedFileCardProps = {
  /** id копии на полке - из ответа check_file. */
  id: string
}

/** Состояние на метке: решение проверяющего или человека, который разрешил файл мимо него. */
export type CheckedFileStatus = AttachmentStatus | 'allowed'
