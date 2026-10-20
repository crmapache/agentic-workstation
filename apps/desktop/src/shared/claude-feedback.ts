/**
 * Обратная связь автору из панели Claude Code (как в ACC): вид обращения, вложения,
 * исход отправки. Файлы выбирает и держит главный процесс - окно знает только id, имя и
 * размер и при отправке называет id: путь не может утечь с экрана, который отправляет
 * данные наружу, и окно не может назвать файл, которого человек не выбирал.
 */

/** Ошибка, идея или просто привет: у каждого своя подсказка в поле. */
export type FeedbackKind = 'bug' | 'idea' | 'hello'

export const FEEDBACK_KINDS: readonly FeedbackKind[] = ['bug', 'idea', 'hello']

const MEGABYTE = 1024 * 1024

/** Сколько файлов, какого размера каждый и сколько всего - сервис проверяет ещё раз у себя. */
export const FEEDBACK_MAX_FILES = 10
export const FEEDBACK_MAX_FILE_BYTES = 10 * MEGABYTE
export const FEEDBACK_MAX_TOTAL_BYTES = 20 * MEGABYTE

/** Длиннее - уже не заметка, и телеграм, куда уходит сообщение, его обрежет. */
export const FEEDBACK_MAX_TEXT_CHARS = 4000

/** Почта для ответа - не длиннее, чем её хранят настройки панели. */
export const FEEDBACK_MAX_EMAIL_CHARS = 200

/** Выбранный файл, каким его видит окно: без пути. */
export type FeedbackAttachment = { id: string; name: string; bytes: number }

/**
 * Что из выбранного в диалоге не встало в список - счётом по причинам, слова - у окна:
 * больше потолка файла, не влезло в 10 файлов или общий бюджет, не читается, уже в списке.
 */
export type FeedbackPickNote = {
  tooBig: number
  noRoom: number
  unreadable: number
  already: number
}

/** Список вложений и итог последнего выбора файлов; note null - сказать нечего. */
export type FeedbackState = { attachments: FeedbackAttachment[]; note: FeedbackPickNote | null }

/**
 * Отправка. conversationId - вкладка, о которой отладочный отчёт (logs); null - вкладки
 * нет, в отчёте только версии и журнал панели.
 */
export type FeedbackSendRequest = {
  kind: FeedbackKind
  text: string
  email: string
  logs: boolean
  conversationId: string | null
}

/**
 * Файл, который не уехал, хотя был в списке: пропал с диска, вырос сверх потолка (журнал,
 * в который пишут прямо сейчас), не влез в общий бюджет.
 */
export type FeedbackLeftReason = 'gone' | 'grew' | 'noRoom'

export type FeedbackLeft = { name: string; reason: FeedbackLeftReason }

/**
 * Почему не ушло: нет ответа (сеть), слишком много за раз (413), слишком часто (429),
 * сервис отказал в самом сообщении (400, 403), сервис не смог (остальное).
 */
export type FeedbackFailure = 'network' | 'tooLarge' | 'tooMany' | 'refused' | 'service'

/**
 * Исход отправки и список вложений после неё: ушедшее сообщение уносит свои файлы, иначе
 * следующее молча повезло бы вложения предыдущего.
 */
export type FeedbackOutcome =
  | { sent: true; left: FeedbackLeft[]; state: FeedbackState }
  | { sent: false; failure: FeedbackFailure; status: number | null; state: FeedbackState }

/**
 * Куда ведут сердечко и карточка автора. Окно называет ссылку, а не адрес: открыть через
 * этот канал можно только эти страницы.
 */
export type FeedbackLink = 'github' | 'tip' | 'author'

export const FEEDBACK_LINK_IDS: readonly FeedbackLink[] = ['github', 'tip', 'author']

/**
 * Адреса ссылок. Звезда - публичный репозиторий IDE (звезду ставят там: поставить её
 * отсюда значило бы просить доступ на запись в репозитории человека). Чаевые - страница
 * автора на Ko-fi: сумма и способ выбираются там, деньги через IDE не идут. Карточка
 * автора помечена своим источником: реклама в панели одна, и стоит ли она места - вопрос
 * с ответом.
 */
export const FEEDBACK_LINKS: Record<FeedbackLink, string> = {
  github: 'https://github.com/crmapache/amazing-ide',
  tip: 'https://ko-fi.com/mzpizote',
  author: 'https://snakein.com/?utm_source=amazing-ide&utm_medium=app&utm_campaign=side-menu',
}
