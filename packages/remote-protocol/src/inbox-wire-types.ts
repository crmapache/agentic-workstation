/**
 * Уведомления IDE на телефоне (ADR 0245). Путей машины здесь нет: проект - ключом и именем, у
 * кнопки open - только адрес https или карточка трекера ключом проекта и id; путь файла и папки,
 * который открыла бы кнопка в окне, телефону не едет вовсе.
 */

/**
 * Как громко (ADR 0243): attention - выделено и будит телефон пушем, normal - обычное, quiet -
 * только в ленте: ни пуша, ни метки на вкладке сверх числа ждущих.
 */
export type InboxLevelWire = 'attention' | 'normal' | 'quiet'

/**
 * Кнопка уведомления. kind - вид кнопки окна (reply, run, open, dismiss, allow, deny, approve,
 * revise, answer, showRun, openChat, runAgain, resume, showCalendar, syncCalendar); телефон
 * нажимает reply, run и dismiss, open с карточкой или https открывает сам, остальные - за столом.
 * label пуст - подпись по виду даёт телефон.
 */
export type InboxActionWire = {
  id: string
  kind: string
  label: string
  primary: boolean
  /** open со ссылкой на карточку трекера: где она на досках машины; null - не карточка или её нет. */
  card: { projectKey: string; cardId: string } | null
  /** open с адресом https - его телефон открывает своим браузером; null - путь машины или не open. */
  url: string | null
}

/**
 * Ход запуска, который начала кнопка run (ADR 0243): queued, running, done, failed, stopped, quiet
 * (проверка не нашла нового), sent (карточка ушла в очередь). at - когда, мс по часам IDE.
 */
export type InboxProgressWire = { state: string; at: number }

/**
 * Уведомление. kind - question, permission, plan, report, failure, message, reminder; tone - info,
 * attention, success, danger. body - Markdown, урезанный с пометкой, если длинный. source - от
 * кого (имя задания, вкладка разговора). Время - мс по часам IDE; readAt и doneAt 0 - не
 * прочитано, открыто. outcome - чем закрыто: слово (dismissed, withdrawn, cancelled, answered) или
 * подпись нажатой кнопки.
 */
export type InboxItemWire = {
  id: string
  kind: string
  level: InboxLevelWire
  tone: string
  title: string
  body: string
  source: string
  /** Проект уведомления: ключ и имя; null - уведомление IDE без проекта. */
  project: { key: string; name: string } | null
  /** Разрешение: инструмент и что именно; сбой - подробность CLI. */
  tool: string
  detail: string
  createdAt: number
  arrivedAt: number
  readAt: number
  doneAt: number
  outcome: string
  progress: InboxProgressWire | null
  actions: InboxActionWire[]
}

/**
 * Лента: открытые новые первыми, за ними недавно закрытые. cut - не всё влезло в кадр (отпали
 * старые закрытые, потом старые открытые): телефон говорит об этом, а не делает вид, что их нет.
 */
export type InboxListWire = { items: InboxItemWire[]; cut: boolean }

/**
 * Уведомления в списке машины. revision растёт с каждой переменой ленты: телефон перечитывает
 * открытый экран, когда номер сменился. count - сколько ждёт человека, как число на колокольчике
 * окна (вопросы прогонов и всё непрочитанное открытое).
 */
export type InboxSummaryWire = { revision: number; count: number }
