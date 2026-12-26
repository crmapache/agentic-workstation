import { dialog } from 'electron'
import type { BrowserWindow } from 'electron'

/**
 * Подтверждение человеком того, что агент отдаёт наружу (ADR 0278). Системным окном, а не карточкой в
 * ленте: карточку мог бы нажать другой агент, управляющий окном IDE.
 */
export type ArtifactConfirm = {
  /** files - что уедет вместе со страницей, кроме текста: имена файлов. */
  share: (title: string, files: readonly string[]) => Promise<boolean>
  /** by - имя ИИ, которым ответ будет подписан. */
  reply: (title: string, text: string, by: string) => Promise<boolean>
}

/** Имён немного: окно системное и не прокручивается. */
const SHOWN_FILES = 12

const filesLine = (files: readonly string[]): string =>
  files.length > SHOWN_FILES
    ? `${files.slice(0, SHOWN_FILES).join(', ')} and ${files.length - SHOWN_FILES} more`
    : files.join(', ')

export const artifactConfirm = (getWindow: () => BrowserWindow | null): ArtifactConfirm => {
  const ask = async (message: string, detail: string, yes: string) => {
    const options = {
      type: 'question' as const,
      message,
      detail,
      buttons: [yes, 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    }
    const window = getWindow()
    const { response } = window
      ? await dialog.showMessageBox(window, options)
      : await dialog.showMessageBox(options)

    return response === 0
  }

  return {
    share: (title, files) =>
      ask(
        `Open "${title}" to anyone with the link?`,
        [
          'An agent asks to share this page. It opens without signing in, with its pictures and files. You can close the link at any time.',
          files.length > 0 && `Files on the page: ${filesLine(files)}.`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        'Open the link',
      ),
    reply: (title, text, by) =>
      ask(
        `Answer a guest on "${title}"?`,
        `Everyone with the link will see this answer, signed "${by}" and marked as AI:\n\n${text}`,
        'Send',
      ),
  }
}
