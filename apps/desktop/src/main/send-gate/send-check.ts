import { attachmentName, checkAttachments, attachmentsRefusal } from './send-files'
import { newLines, newsText } from './send-news'
import { textMismatch, normalizeMessage } from './send-text'

/**
 * Решение перед отправкой сообщения людям (ADR 0240) - общее у Browser и Computer Use. Отправка
 * идёт, только если поле держит ровно одобренный текст, у поля ровно одобренные вложения и в
 * переписке нет ничего нового с тех пор, как модель её прочла. Чистая функция - держит тест;
 * факты приносят коннекторы прямо перед нажатием.
 */

export type SendFacts = {
  /** Текст, который одобрил человек. */
  approved: string
  /** Что поле держит сейчас. */
  field: string
  /** Одобренные вложения: пути или имена файлов. */
  files: readonly string[]
  /** Имена файлов, которые видно у поля сейчас. */
  shownFiles: readonly string[]
  /** Превью вложений у поля без имени файла (картинки). */
  unnamedPreviews: number
  /** Переписка, какой модель её прочла, - строками. */
  before: readonly string[]
  /** Переписка сейчас, без самого поля и его вложений. */
  after: readonly string[]
}

export type SendVerdict =
  | { ok: true }
  | {
      ok: false
      reason: string
      /** Отказ из-за новых сообщений: то, что сейчас в переписке, считается прочитанным. */
      isNews: boolean
    }

/** Что делать модели после отказа из-за новых сообщений: остановиться и спросить человека. */
const NEWS_NEXT =
  'Nothing was sent. Tell the user what is new, and if the message no longer fits, suggest a new version. Send only after the user approves again: these lines now count as read.'

/** Что делать после расхождения текста или вложений: поправить и проверить снова. */
const FIX_NEXT =
  'Nothing was sent. Fix the field (type the approved text again) or the attachments, then call send again. If the approved text itself should change, ask the user first.'

/**
 * Строки, которые не новость: строки самого сообщения (превью черновика в списке чатов) и
 * имена одобренных вложений (их карточки появляются у поля после набора).
 */
const expectedLine = (approved: string, files: readonly string[]) => {
  const lines = new Set(
    normalizeMessage(approved)
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean),
  )
  const names = files.map((file) => attachmentName(file).toLowerCase())

  return (line: string) =>
    lines.has(line) || names.some((name) => name && line.toLowerCase().includes(name))
}

/** Можно ли нажимать отправку сейчас; нельзя - почему и что делать. */
export const judgeSend = (facts: SendFacts): SendVerdict => {
  const mismatch = textMismatch(facts.approved, facts.field)

  if (mismatch) return { ok: false, reason: `${mismatch}\n${FIX_NEXT}`, isNews: false }

  const attachments = attachmentsRefusal(
    checkAttachments(facts.files, facts.shownFiles),
    facts.unnamedPreviews,
  )

  if (attachments) return { ok: false, reason: `${attachments}\n${FIX_NEXT}`, isNews: false }

  const news = newLines(facts.before, facts.after, expectedLine(facts.approved, facts.files))

  if (news.length) {
    return {
      ok: false,
      reason: `New in the conversation since you read it:\n${newsText(news)}\n${NEWS_NEXT}`,
      isNews: true,
    }
  }

  return { ok: true }
}

/** Слова человека, одобрившие отправку: без них send не идёт вовсе. */
export const APPROVAL_PROPERTY = {
  approval: {
    type: 'string',
    description:
      "The user's own words in this chat that approved sending this exact text (quote them). In a goal run: the goal's words that ask to send it. Ask first if nobody approved it.",
  },
} as const

/** Описание аргумента одобренных вложений - одно на оба коннектора. */
export const FILES_PROPERTY = {
  files: {
    type: 'array',
    items: { type: 'string' },
    description:
      'Every attachment the user approved, as full paths of the files (or their names). Empty or left out: the message must have no attachments.',
  },
} as const

/** Отказ без слов человека: модель спрашивает его, а не отправляет. */
export const NO_APPROVAL =
  '"approval" must quote the user\'s words in this chat that approved sending this exact text. If they did not approve it, show them the text and ask.'
