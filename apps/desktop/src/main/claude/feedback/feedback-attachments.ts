import { stat, readFile } from 'node:fs/promises'
import { basename } from 'node:path'

import type { FeedbackLeft, FeedbackPickNote, FeedbackAttachment } from '@shared/claude-feedback'
import { FEEDBACK_MAX_FILES } from '@shared/claude-feedback'

import type { PickedFile } from './feedback-budget'
import { admitPicked, fitForSending } from './feedback-budget'

/** Файл, готовый в форму: имя и байты. */
export type OutgoingFile = { name: string; bytes: Uint8Array }

/** Доступ к диску - отдельно, чтобы тест подставил свой. */
export type FileAccess = {
  /** Размер обычного файла; null - не файл или не читается. */
  size: (path: string) => Promise<number | null>
  read: (path: string) => Promise<Uint8Array | null>
}

const DISK: FileAccess = {
  size: async (path) => {
    const info = await stat(path).catch(() => null)

    return info?.isFile() ? info.size : null
  },
  read: (path) => readFile(path).catch(() => null),
}

/**
 * Файлы, выбранные для отзыва. Список живёт здесь, окну - только id, имя и размер:
 * экран, который отправляет данные на чужой сервер, не может выдать путь, которого не
 * знает, и не может назвать файл, которого человек не выбирал, - отправляется «файл за
 * id 3», а не «файл по такому пути». Размер берётся с диска, а не со слов того, кто
 * предложил файл, и читается заново при отправке.
 */
export class FeedbackAttachments {
  private picked: PickedFile[] = []
  private nextId = 1

  constructor(private readonly files: FileAccess = DISK) {}

  list(): FeedbackAttachment[] {
    return this.picked.map(({ id, name, bytes }) => ({ id, name, bytes }))
  }

  /** Список полон: открывать диалог незачем. */
  get isFull(): boolean {
    return this.picked.length >= FEEDBACK_MAX_FILES
  }

  /** Добавить выбранное в диалоге; ответ - что сказать о том, что не встало. */
  async add(paths: readonly string[]): Promise<FeedbackPickNote | null> {
    const candidates = await Promise.all(
      paths.map(async (path) => ({
        path,
        name: basename(path),
        bytes: await this.files.size(path),
      })),
    )
    const { picked, note } = admitPicked(this.picked, candidates, () => `a${this.nextId++}`)

    this.picked = picked

    return note
  }

  remove(id: string): void {
    this.picked = this.picked.filter((file) => file.id !== id)
  }

  /** Список уходит вместе с письмом, к которому был приложен. */
  clear(): void {
    this.picked = []
  }

  /**
   * Файлы, какими они на диске сейчас, - и названное то, что пришлось оставить. Файл,
   * который пропал между проверкой и чтением, тоже остаётся названным, а не теряется.
   */
  async outgoing(): Promise<{ files: OutgoingFile[]; left: FeedbackLeft[] }> {
    const sized = await Promise.all(
      this.picked.map(async (file) => ({ file, bytes: await this.files.size(file.path) })),
    )
    const { going, left } = fitForSending(sized)
    const files: OutgoingFile[] = []

    for (const file of going) {
      const bytes = await this.files.read(file.path)

      if (bytes) files.push({ name: file.name, bytes })
      else left.push({ name: file.name, reason: 'gone' })
    }

    return { files, left }
  }
}
