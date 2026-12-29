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
 * revise, answer, showRun, openChat, runAgain, resume, showCalendar, syncCalendar); open с
 * карточкой или https телефон открывает сам. label пуст - подпись по виду даёт телефон.
 */
export type InboxActionWire = {
  id: string
  kind: string
  label: string
  primary: boolean
  /**
   * Примет ли IDE это нажатие с телефона (ADR 0257, 0307): длина просьбы его не закрывает, но IDE
   * постарше (до ADR 0307) разрешить длинную не даёт. Нет поля - IDE постарше, она принимает только reply, run и dismiss.
   */
  atPhone?: boolean
  /** open со ссылкой на карточку трекера: где она на досках машины; null - не карточка или её нет. */
  card: { projectKey: string; cardId: string } | null
  /** open с адресом https - его телефон открывает своим браузером; null - путь машины или не open. */
  url: string | null
  /** openVault: запись хранилища, которую ИИ просит заполнить (ADR 0260); null - не она. */
  entry?: string | null | undefined
}

/**
 * Ход запуска, который начала кнопка run (ADR 0243): queued, running, done, failed, stopped, quiet
 * (проверка не нашла нового), sent (карточка ушла в очередь). at - когда, мс по часам IDE.
 */
export type InboxProgressWire = { state: string; at: number }

/** Палец вверх или вниз. */
export type InboxRatingWire = 'up' | 'down'

/**
 * Уведомление. kind - question, permission, plan, report, failure, message, reminder; tone - info,
 * attention, success, danger. body - Markdown, урезанный с пометкой, если длинный. source - от
 * кого (имя задания, вкладка разговора). Время - мс по часам IDE; readAt и doneAt 0 - не
 * прочитано, открыто. outcome - чем закрыто: слово (dismissed, withdrawn, cancelled, answered,
 * tidied) или подпись нажатой кнопки.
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
  /**
   * Просьба доехала не целиком - здесь её начало: телефон говорит об этом, ответить можно (ADR
   * 0307). Нет поля - IDE постарше.
   */
  truncated?: boolean
  createdAt: number
  arrivedAt: number
  readAt: number
  doneAt: number
  outcome: string
  /**
   * Закрыла уборка ИИ (ADR 0290): почему - её словами; такое можно вернуть (inbox.putBack). null -
   * закрыто иначе или открыто; нет поля - IDE старше.
   */
  tidied?: { reason: string } | null | undefined
  progress: InboxProgressWire | null
  /**
   * Оценка человека (ADR 0308): up - полезное, down - отвлекло зря, null - не оценено. Нет поля - IDE
   * старше и оценок не принимает.
   */
  rating?: InboxRatingWire | null | undefined
  actions: InboxActionWire[]
  /** Когда показать (мс, часы IDE): у запланированного напоминания - в будущем. Нет поля - IDE старше. */
  deliverAt?: number | undefined
  /**
   * Вопросы AskUserQuestion (kind question): по ним телефон рисует форму ответа (ADR 0259). Нет
   * поля - IDE старше.
   */
  questions?: InboxQuestionWire[] | undefined
  /**
   * Прогон задания, приславший уведомление: проект ключом и id - для кнопок showRun и openChat,
   * которые телефон открывает своим экраном прогона. null - не прогон; нет поля - IDE старше.
   */
  run?: { projectKey: string; runId: string } | null | undefined
}

/** Вопрос с вариантами, как его видит окно: варианты, свой ответ и можно ли несколько. */
export type InboxQuestionWire = {
  question: string
  header: string
  options: { label: string; description: string }[]
  multiSelect: boolean
}

/**
 * Лента: открытые новые первыми, за ними недавно закрытые. cut - не всё влезло в кадр (отпали
 * старые закрытые, потом старые открытые): телефон говорит об этом, а не делает вид, что их нет.
 */
export type InboxListWire = {
  items: InboxItemWire[]
  cut: boolean
  /**
   * Запланированные напоминания (ADR 0259): ещё не показаны, ближние первыми. Нет поля - IDE
   * старше.
   */
  scheduled?: InboxItemWire[] | undefined
  /** Уборка ленты ИИ (ADR 0290); нет поля - IDE старше и уборки не знает. */
  tidy?: InboxTidyWire | undefined
}

/**
 * Уборка ленты. can - есть что разбирать: открытое, которое ИИ разрешено закрыть. now - идёт
 * (working), кончилась (done: сколько закрыто и есть ли что вернуть) или отказ (failed: noAnswer -
 * модель не ответила, detail - её слова); null - показывать нечего.
 */
export type InboxTidyWire = {
  can: boolean
  now:
    | { state: 'working' }
    | { state: 'done'; cleared: number; canUndo: boolean }
    | { state: 'failed'; error: string; detail: string }
    | null
}

/**
 * Уведомления в списке машины. revision растёт с каждой переменой ленты: телефон перечитывает
 * открытый экран, когда номер сменился. count - сколько ждёт человека, как число на колокольчике
 * окна (вопросы прогонов и всё непрочитанное открытое).
 */
export type InboxSummaryWire = { revision: number; count: number }
