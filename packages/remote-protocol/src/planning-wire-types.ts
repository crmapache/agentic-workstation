/**
 * Ответы чтения календаря и трекера (ADR 0232). Секретов здесь нет: полной ссылки ICS, адресов
 * страниц, которые читает ИИ, и путей проектов телефон не получает - только то, что видно на
 * сетке и доске окна.
 */

/** Формат часов IDE (ADR 0206): телефон пишет время встреч так же, как окно. */
export type ClockFormatWire = '12h' | '24h'

/**
 * Источник календаря: имя, цвет (номер токена `--color-calendar-N`) и как он читался. phase -
 * как у окна: idle, queued, running или away (ждёт, пока человек отойдёт от Mac). failure - код
 * причины, по которой источник не прочитался в последний раз; null - прочитался.
 */
export type CalendarSourceWire = {
  id: string
  name: string
  color: number
  kind: string
  phase: string
  lastOkAt: number | null
  failure: string | null
}

/** Человек встречи: имя и почта, что нашлись у источника. */
export type CalendarPersonWire = { name: string; email: string | null }

/**
 * Встреча на сетке: событие или его дубли из нескольких календарей (sourceIds, первый -
 * главный). Начало и конец - мс UTC; у события на весь день - allDay с датами, как в окне.
 * Ссылки - только https, их проверила IDE.
 */
export type CalendarMeetingWire = {
  key: string
  sourceIds: string[]
  title: string
  start: number
  end: number
  allDay: { from: string; to: string } | null
  /** confirmed, tentative, cancelled. */
  status: string
  /** busy, free, tentative, away. */
  busy: string
  /** accepted, tentative, declined, pending, organizer, unknown. */
  response: string
  /** call, in-person, unknown. */
  format: string
  joinUrl: string | null
  location: string | null
  locationUrl: string | null
  organizer: CalendarPersonWire | null
  attendees: CalendarPersonWire[]
  /** Событие в самом источнике (страница Google); null - негде открыть. */
  link: string | null
  links: { label: string; url: string }[]
}

/** Две встречи заняли одно время: общий отрезок, мягкая (одна под вопросом), видел ли человек. */
export type CalendarOverlapWire = {
  key: string
  a: string
  b: string
  start: number
  end: number
  soft: boolean
  seen: boolean
}

/**
 * Календарь за период. workHours - минуты от полуночи, workDays - по Date.getDay: сетка
 * телефона открывается на начале рабочего дня, как окно. workSpans - когда рабочие часы закреплены за
 * своим поясом (ADR 0293): сами отрезки за период, мс, - пояс считает IDE, а телефон кладёт их на свои
 * часы; нет поля - часы и дни местные или IDE старше. cut - не все встречи влезли в кадр
 * (поздние отброшены): телефон говорит об этом, а не делает вид, что дальше пусто.
 */
export type CalendarWire = {
  sources: CalendarSourceWire[]
  meetings: CalendarMeetingWire[]
  overlaps: CalendarOverlapWire[]
  clock: ClockFormatWire
  workHours: { from: number; to: number }
  workDays: number[]
  workSpans?: { from: number; to: number }[] | undefined
  cut: boolean
}

/** Срок карточки без пояса: дата и, если есть, время «HH:MM» - местные там, где смотрят. */
export type TrackerDueWire = { date: string; time: string | null }

/**
 * Открытые пункты лога карточки (ADR 0237): сколько их и ближайший срок проверки среди них (null -
 * ни у одного нет срока). Свой срок у пунктов отдельный: срок карточки они не трогают.
 */
export type TrackerChecksWire = { open: number; next: TrackerDueWire | null }

/**
 * Подзадача карточки (ADR 0296): текст, галочка, свой день (null - по сроку карточки) и чего она
 * ждёт словами (пусто - можно делать).
 */
export type TrackerSubtaskWire = {
  id: string
  text: string
  done: boolean
  due: TrackerDueWire | null
  waits: string
}

/**
 * Карточка в списке: номер (null - ещё не выдан), заголовок, срок, повторяется ли, приоритет
 * (1 - самый срочный, 4 - без), в работе, сделана, ждёт ли (blocked) и номера тех несделанных, кого
 * ждёт (waits; null - у той карточки нет номера). run - состояние её прогона в очереди сценариев
 * на этом компьютере; null - не отправлялась.
 */
export type TrackerCardSummaryWire = {
  id: string
  number: number | null
  title: string
  subtitle: string
  due: TrackerDueWire | null
  repeat: boolean
  priority: number
  doing: boolean
  done: boolean
  blocked: boolean
  waits: (number | null)[]
  /**
   * Чего ещё ждёт, кроме задач (ADR 0274): тексты обстоятельств, которые не случились, и чего ждут
   * подзадачи, если держат карточку они (ADR 0296). Нет поля - IDE старше.
   */
  obstacles?: string[] | undefined
  /**
   * День карточки (ADR 0296): срок или ближайшая неотмеченная подзадача - по нему она стоит на неделе и
   * ждёт человека, а due - срок всей задачи. Нет поля - IDE старше.
   */
  day?: TrackerDueWire | null | undefined
  /** Сколько подзадач сделано и сколько всего. Нет поля - их нет или IDE старше. */
  steps?: { done: number; total: number } | undefined
  run: string | null
  /** Открытые пункты лога (ADR 0237). Нет поля - IDE старше. */
  checks?: TrackerChecksWire | undefined
}

/**
 * Колонка доски. day - день колонки «YYYY-MM-DD» у потока недели. hiddenDone - сколько
 * сделанных карточек не уехало: доска не влезла в кадр целиком, а открытые важнее.
 */
export type TrackerGroupWire = {
  id: string
  title: string
  subtitle: string
  day: string | null
  cards: TrackerCardSummaryWire[]
  hiddenDone: number
}

/**
 * Часть листа: неделя недельного листа (семь колонок с днями, ADR 0289) или весь канбан - одной
 * частью без названия. У IDE до листов - поток проекта трекера.
 */
export type TrackerFlowWire = {
  id: string
  title: string
  subtitle: string
  groups: TrackerGroupWire[]
}

/** Лист доски (вкладка окна); у IDE до листов - проект трекера. */
export type TrackerProjectWire = { id: string; title: string; flows: TrackerFlowWire[] }

/**
 * Доска проекта IDE: листы (вкладки окна); пусто - доски у проекта нет. clock - формат
 * часов IDE: срок со временем телефон пишет так же, как окно.
 */
export type TrackerBoardWire = { projects: TrackerProjectWire[]; clock: ClockFormatWire }

/**
 * Номера карточек доски проекта (ADR 0313): по ним «#702» в разговоре становится ссылкой на карточку.
 * Доски у проекта нет - пусто.
 */
export type TrackerNumbersWire = { cards: { number: number; id: string }[] }

/** Где карточка лежит: лист, его часть (у канбана - пусто) и колонка или день - названиями. */
export type TrackerPlaceWire = { project: string; flow: string; group: string }

/** Связанная карточка: кого ждёт или кто ждёт её; done - её уже можно не ждать. */
export type TrackerRefWire = { id: string; number: number | null; title: string; done: boolean }

/** Правило повтора, как в окне (ADR 0103): каждые every единиц, дни недели, от дня выполнения. */
export type TrackerRepeatWire = {
  every: number
  unit: string
  weekdays: number[]
  fromDone: boolean
}

/**
 * Файл комментария карточки (ADR 0236): имя, размер и картинка ли он. thumbnail - миниатюра
 * картинки (data URL JPEG), только если байты уже лежат на машине и она влезла в кадр; null -
 * картинка плашкой, как файл. Сам файл телефону не едет: целиком он в IDE.
 */
export type TrackerFileWire = {
  id: string
  name: string
  size: number
  picture: boolean
  thumbnail: string | null
}

/**
 * Как решён пункт лога (ADR 0237): кто решил (как автор комментария: 'person' или провайдер, via -
 * откуда агент), когда (мс по часам IDE) и как - Markdown, длинный урезан с пометкой.
 */
export type TrackerResolutionWire = {
  author: string
  via: string | null
  at: number
  text: string
}

/**
 * Комментарий карточки (ADR 0236). author - 'person' (человек в окне IDE) или провайдер ИИ, чей
 * разговор его написал (claude, codex, ...; 'ai' - провайдер неизвестен). Время - мс по часам
 * IDE; editedAt null - текст не правили. text - Markdown, длинный урезан с пометкой.
 */
export type TrackerCommentWire = {
  id: string
  author: string
  createdAt: number
  editedAt: number | null
  text: string
  files: TrackerFileWire[]
  /**
   * Откуда агент (ADR 0237): название вкладки, задания по расписанию или сценария на момент
   * записи; null - человек или ИИ неизвестно откуда. Нет поля - IDE старше.
   */
  via?: string | null | undefined
  /**
   * Пункт лога (ADR 0237): open - ещё не решён (ждём ответа, обещание, проверка), resolved -
   * решён; null - обычная запись лога. Нет поля - IDE старше.
   */
  status?: 'open' | 'resolved' | null | undefined
  /** Когда проверить открытый пункт; null - без срока. Нет поля - IDE старше. */
  due?: TrackerDueWire | null | undefined
  /** Как решён пункт; null - не решён. Нет поля - IDE старше. */
  resolution?: TrackerResolutionWire | null | undefined
}

/**
 * Карточка целиком. description - заметка как есть (Markdown), урезанная с пометкой, если не
 * влезла. scenario - сценарий карточки названием; name null - сценария больше нет на полках.
 */
export type TrackerCardWire = TrackerCardSummaryWire & {
  place: TrackerPlaceWire
  description: string
  rule: TrackerRepeatWire | null
  doneAt: number | null
  blockers: TrackerRefWire[]
  unblocks: TrackerRefWire[]
  /** Подзадачи по порядку (ADR 0296). Нет поля - IDE старше: отмечать их с телефона нельзя. */
  subtasks?: TrackerSubtaskWire[] | undefined
  /** Все обстоятельства карточки, и случившиеся (ADR 0274). Нет поля - IDE старше. */
  allObstacles?: { text: string; done: boolean }[] | undefined
  scenario: { name: string | null } | null
  clock: ClockFormatWire
  /** Лог карточки (ADR 0236), старые сверху, последние сколько влезло. Нет поля - IDE старше. */
  comments?: TrackerCommentWire[] | undefined
  /** Сколько комментариев постарше не уехало: их телефон отсылает к IDE. Нет поля - IDE старше. */
  earlierComments?: number | undefined
  /** Колонка, где карточка лежит: перенос с телефона (ADR 0259). Нет поля - IDE старше. */
  groupId?: string | undefined
  /**
   * Почему карточка закрыта на правку (ADR 0110): run - её сценарий в очереди, done - сделан
   * сценарием; null - открыта. Закрытая принимает только текст и отметки. Нет поля - IDE старше.
   */
  lock?: 'run' | 'done' | null | undefined
  /**
   * Тексты, которые доехали ровно такими, как в IDE (ADR 0259): не урезаны и без меток папок
   * ({project}, ~). Только их телефон даёт править - иначе сохранил бы обрезок или метку вместо
   * пути. Нет поля - IDE старше.
   */
  exact?: { title: boolean; subtitle: boolean; description: boolean } | undefined
}

/** Открытая задача доски какого-то проекта машины: чей проект (ключ) и где на доске. */
export type TrackerTaskWire = TrackerCardSummaryWire & {
  projectKey: string
  place: TrackerPlaceWire
}

/**
 * Открытая работа всех досок: несделанные карточки и сделанные с открытыми пунктами лога (ADR
 * 0237), по сроку внимания (tracker-attention.ts); cut - не все влезли в кадр (ушли без срока и
 * поздние).
 */
export type TrackerTasksWire = { tasks: TrackerTaskWire[]; cut: boolean; clock: ClockFormatWire }

/**
 * Версии календаря и трекера в списке машины: растут с каждой переменой. Телефон перечитывает
 * открытый экран, когда номер сменился, - без подписки и без кнопки «обновить».
 */
export type PlanningRevisions = { calendar: number; tracker: number }
