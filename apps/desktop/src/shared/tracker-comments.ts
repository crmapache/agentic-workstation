/**
 * Комментарии карточки трекера (ADR 0236): лог под названием и описанием. Описание - исходная
 * задача, а всё, что случилось по ней потом (находки, результат, смена плана), дописывается
 * комментарием - так видно, как шла работа. Комментарий - текст и файлы (скриншоты, фото,
 * документы); файлы лежат в облаке шифром отдельно от записей и качаются, только когда их
 * открывают.
 */

import type { TrackerDue } from './tracker'

/**
 * Откуда пришёл агент (ADR 0237): разговор вкладки, прогон задания по расписанию или сценарий
 * очереди - id и имя на момент записи (вкладку потом переименуют, задание удалят - подпись
 * остаётся).
 */
export type TrackerAuthorSource = { kind: 'chat' | 'task' | 'scenario'; id: string; title: string }

/**
 * Кто написал: человек (окно IDE) или ИИ - провайдер, чей разговор позвал инструмент
 * (claude, codex, ...), и откуда он (via). У ИИ без известного провайдера - 'ai'.
 */
export type TrackerAuthor =
  { kind: 'person' } | { kind: 'ai'; provider: string; via?: TrackerAuthorSource | null }

/**
 * Статус комментария (ADR 0237): нет - запись лога; open - пункт, который ещё не решён (ждём
 * ответа, обещание, проверка), у него может быть свой срок; resolved - решён, остаётся в логе на
 * своём месте со строкой решения.
 */
export type TrackerCommentStatus = 'open' | 'resolved'

/** Кто и когда решил пункт и как: цитата ответа, ссылка на сообщение, что сделано. */
export type TrackerResolution = { by: TrackerAuthor; at: number; text: string }

/**
 * Где файл сейчас. local - байты на этом компьютере (можно смотреть и открывать); cloud - в облаке,
 * скачается по первому взгляду; pending - его приложили на другом компьютере, и в облако он ещё
 * не доехал. erased - байтов больше нет нигде: файл удалили навсегда ради места (ADR 0277), в логе
 * осталась строка о нём.
 */
export type TrackerFileState = 'local' | 'cloud' | 'pending' | 'erased'

/**
 * Почему свой файл не уходит в облако: accountFull - место аккаунта кончилось (ADR 0276), unreadable -
 * файл здесь не читается или короче своей записи. Такой файл пробуется снова через час.
 */
export type TrackerFileProblem = 'accountFull' | 'unreadable'

/** Файл комментария. type - MIME по расширению: по нему окно решает, показывать ли картинку. */
export type TrackerFile = {
  id: string
  name: string
  size: number
  type: string
  state: TrackerFileState
  /** Своё ещё не доехало до облака: на других компьютерах его пока не видно. */
  uploading: boolean
  /** Почему своё не уходит; null - уходит или уже ушло. */
  problem: TrackerFileProblem | null
}

export type TrackerComment = {
  id: string
  cardId: string
  text: string
  author: TrackerAuthor
  createdAt: number
  /** Когда текст правили; null - не правили. */
  editedAt: number | null
  files: TrackerFile[]
  /** null - обычная запись лога. */
  status: TrackerCommentStatus | null
  /** Когда проверить пункт (местное время); у записи лога - null. Срок карточки он не трогает. */
  due: TrackerDue | null
  /** Как решён; null - не решён (или открыт снова). */
  resolution: TrackerResolution | null
}

/** Файл, положенный в папку файлов трекера, но ещё не в комментарии: его id уходит в правку. */
export type TrackerStagedFile = Pick<TrackerFile, 'id' | 'name' | 'size' | 'type'>

/** Потолки комментария: текст - как описание карточки, файлов - не свалка. */
export const COMMENT_LIMITS = {
  text: 20_000,
  /** Пояснение решения: цитата ответа и ссылка, а не второй лог. */
  resolution: 4_000,
  files: 20,
  name: 255,
} as const

/** Удалённые файлы уходят из облака и с диска через столько дней: до того их возвращает «Undo». */
export const TRACKER_FILE_KEEP_DAYS = 30

/** Картинка ли файл: её окно показывает превью, а модель может прочесть глазами. */
export const isPictureFile = (file: Pick<TrackerFile, 'type'>): boolean =>
  file.type.startsWith('image/')

/**
 * Правки комментариев - часть TrackerOp (shared/tracker.ts). Новый - всегда запись лога: пункт, который
 * ещё не решён, теперь подзадача (ADR 0296). Прежние открытые пункты (ADR 0237) живут, пока их не
 * закроют: open false делает пункт записью лога (решённый - сначала открыть снова), due - перенос его
 * срока, resolve - решить с пояснением, reopen - открыть снова.
 */
export type TrackerCommentOp =
  | {
      kind: 'comment.create'
      cardId: string
      text: string
      fileIds?: string[]
    }
  | {
      kind: 'comment.update'
      id: string
      text?: string
      removeFileIds?: string[]
      open?: false
      due?: TrackerDue | null
    }
  | { kind: 'comment.delete'; id: string }
  | { kind: 'comment.resolve'; id: string; text: string }
  | { kind: 'comment.reopen'; id: string }

/** Пункты карточки коротко (ADR 0237): сколько открытых и ближайший срок среди них. */
export type TrackerChecks = { open: number; next: TrackerDue | null }
