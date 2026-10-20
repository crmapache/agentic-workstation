/**
 * Черновик сообщения в поле ввода Claude Code: текст и вложения вперемешку, в том
 * порядке, в каком их положили (ADR 0009, поведение - как в ACC). Окно собирает из него
 * текст для CLI, главный процесс хранит его в очереди и кладёт в ленту, чтобы сообщение
 * рисовалось чипами, а не путями.
 */

/**
 * Вид вложения: файл, картинка, папка, команда, кусок файла из редактора, цитата из
 * ответа и свёрнутая длинная вставка.
 */
export type ChipKind = 'file' | 'img' | 'dir' | 'cmd' | 'ref' | 'quote' | 'paste'

export const CHIP_KINDS: readonly ChipKind[] = [
  'file',
  'img',
  'dir',
  'cmd',
  'ref',
  'quote',
  'paste',
]

export type DraftChip = {
  kind: ChipKind
  /**
   * Что за вложением: путь (от корня проекта или абсолютный), «Image #3» у вставленной
   * картинки, имя команды без «/», «ref1» у цитаты, «pasted» у вставки.
   */
  value: string
  /** Строки у куска файла из редактора: «L12-L18». */
  range?: string | undefined
  /** Вставленная картинка: data URL с байтами - они и едут модели вложением. */
  data?: string | undefined
  /** Куда байты вставленной картинки записаны на диск: путь для копии и после перезапуска. */
  path?: string | undefined
  /** Полный текст цитаты или свёрнутой вставки: он и уходит модели. */
  text?: string | undefined
}

export type DraftToken = { kind: 'text'; value: string } | { kind: 'chip'; chip: DraftChip }

/** Цитата из ответа над полем: уходит строкой «> текст» в начале сообщения. */
export type DraftQuote = { id: string; text: string }

/**
 * Сообщение кусками - для отрисовки там, где оно уже ушло: строка очереди, карточка в
 * ленте. Без байтов картинок: их держит главный процесс, окну хватает подписи.
 */
export type MessageDraft = { tokens: DraftToken[]; quotes: string[] }

/**
 * Что было открыто в редакторе, когда сообщение ушло: путь от корня проекта, имя файла и
 * выделенные строки, если они были. Модель получает это отдельной заметкой, под
 * сообщением в ленте - строка «14 lines from Foo.ts».
 */
export type EditorRef = {
  path: string
  name: string
  from?: number | undefined
  to?: number | undefined
  /** Выделенный текст; длинное выделение не едет - модели называются только строки. */
  text?: string | undefined
}

/**
 * Вложение, которое человек выбрал в системном диалоге или перетащил: путь (от корня
 * проекта, если внутри него, иначе абсолютный) и вид - по нему окно выбирает чип.
 */
export type AttachmentPath = { path: string; kind: 'file' | 'img' | 'dir' }

/** Команда или скилл с диска для подсказки «/»: описание и синтаксис - из frontmatter. */
export type CommandHint = { name: string; description: string; argumentHint: string }

/** Почему улучшение промпта не вышло - код, текст окно берёт из i18n. */
export type ImproveFailure = 'cli-not-found' | 'outdated' | 'timeout' | 'empty' | 'failed'

/** Черновик для отдельного запуска CLI, который его переписывает. */
export type ImproveRequest = {
  /** Текст черновика: вложения заменены маркерами [[1]], [[2]]… */
  draft: string
  /** Что стоит за каждым маркером - по строке, в том же порядке. */
  attachments: string[]
  /** Варианты, мимо которых человек уже прошёл, старые первыми. */
  rejected: string[]
}

export type ImproveOutcome = { ok: true; text: string } | { ok: false; reason: ImproveFailure }

/** Сообщение, вынутое из очереди в поле: куски с байтами картинок и сосед, перед которым оно стояло. */
export type TakenQueued = { text: string; draft: MessageDraft | null; before: string | null }

/**
 * Где картинка чипа, когда её байтов в окне нет (как в ACC): файл (выбранная картинка или
 * записанная вставка - от корня проекта, от «~» или целиком), сообщение очереди или
 * отправленное сообщение. image - её место среди вставленных картинок сообщения.
 */
export type PicturePlace =
  | { kind: 'file'; path: string }
  | { kind: 'queued'; conversationId: string; queuedId: string; image: number }
  | { kind: 'said'; conversationId: string; messageId: string; image: number }

/**
 * Картинка для показа: data URL и размер самой картинки - превью бывает уменьшенной
 * копией большой. Размер 0 - неизвестен (SVG, формат, который IDE не разжимает).
 */
export type PictureView = { data: string; width: number; height: number }

/**
 * Встроенные инструкции кнопки «улучшить промпт» - что она считает «лучше». Своя
 * инструкция человека (Settings → Improve prompt) заменяет этот текст целиком; на экране
 * встроенный стоит подсказкой, а не значением, - иначе его правка в IDE ни до кого не
 * доехала бы. Английский: это промпт модели, а не текст интерфейса.
 */
export const IMPROVE_INSTRUCTIONS = `Rewrite the draft below into a clear, precise prompt for a coding agent working in this repository.

- Answer with the rewritten prompt only. No preamble, no explanation, no quotation marks or code fences around it.
- Write it in the language the draft is written in. An English draft gets an English result, a Russian draft a Russian one, and the same holds for every other language.
- Keep the intent exactly. Do not add requirements, constraints, file names, libraries or acceptance criteria the draft does not imply. Where something is genuinely ambiguous, put a short question or a stated assumption into the prompt instead of deciding it silently.
- Keep the kind of message: a question stays a question, an instruction stays an instruction, a bug report stays a bug report.
- Match the size of the task. A one-line request stays one or two lines. Do not turn a small ask into a checklist, a specification or a plan.
- Be concrete: say what to change, where, and what the result should look like - using only what the draft already gives you.
- Keep every [[n]] marker exactly once and unchanged, and keep them in the order they appear in the draft. Move a marker within the text if the sentence reads better with it somewhere else, but never past another marker: the person put those attachments in that order and the order is part of what they mean.
- Leave code, paths, commands, identifiers and error messages exactly as they are written.`
