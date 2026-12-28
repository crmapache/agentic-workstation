import { dialog } from 'electron'
import type { BrowserWindow } from 'electron'

/** Ответ в ветке, о котором спрашивают человека. */
export type AnswerQuestion = {
  title: string
  text: string
  /** Имя, которым ответ будет подписан. */
  by: string
  /** Ответ уйдёт словами самого человека, без пометки ИИ (ADR 0304). */
  asUser: boolean
  /** Ответ увидят все, у кого есть ссылка; иначе это заметка автора к своей странице. */
  isPublic: boolean
}

/**
 * Подтверждение человеком того, что агент отдаёт наружу (ADR 0278). Системным окном, а не карточкой в
 * ленте: карточку мог бы нажать другой агент, управляющий окном IDE.
 */
export type ArtifactConfirm = {
  /** files - что уедет вместе со страницей, кроме текста: имена файлов. */
  share: (title: string, files: readonly string[]) => Promise<boolean>
  reply: (answer: AnswerQuestion) => Promise<boolean>
}

/** Имён немного: окно системное и не прокручивается. */
const SHOWN_FILES = 12

const filesLine = (files: readonly string[]): string =>
  files.length > SHOWN_FILES
    ? `${files.slice(0, SHOWN_FILES).join(', ')} and ${files.length - SHOWN_FILES} more`
    : files.join(', ')

/** Кто увидит ответ и чьим он будет: человек отпускает слова, только зная и то и другое. */
const answerLine = ({ by, asUser, isPublic }: AnswerQuestion): string => {
  if (!asUser)
    return `Everyone with the link will see this answer, signed "${by}" and marked as AI:`
  const signed = `signed "${by}" as your own words, with no AI mark:`

  return isPublic
    ? `Everyone with the link will see this answer, ${signed}`
    : `An agent wrote this answer. It will be ${signed}`
}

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
    reply: (answer) =>
      ask(
        answer.asUser
          ? `Answer on "${answer.title}" in your name?`
          : `Answer a guest on "${answer.title}"?`,
        `${answerLine(answer)}\n\n${answer.text}`,
        'Send',
      ),
  }
}
