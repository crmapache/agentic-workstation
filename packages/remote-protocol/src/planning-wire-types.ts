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
 * телефона открывается на начале рабочего дня, как окно. cut - не все встречи влезли в кадр
 * (поздние отброшены): телефон говорит об этом, а не делает вид, что дальше пусто.
 */
export type CalendarWire = {
  sources: CalendarSourceWire[]
  meetings: CalendarMeetingWire[]
  overlaps: CalendarOverlapWire[]
  clock: ClockFormatWire
  workHours: { from: number; to: number }
  workDays: number[]
  cut: boolean
}

/** Срок карточки без пояса: дата и, если есть, время «HH:MM» - местные там, где смотрят. */
export type TrackerDueWire = { date: string; time: string | null }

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
  run: string | null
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

export type TrackerFlowWire = {
  id: string
  title: string
  subtitle: string
  groups: TrackerGroupWire[]
}

export type TrackerProjectWire = { id: string; title: string; flows: TrackerFlowWire[] }

/**
 * Доска проекта IDE: проекты трекера (вкладки окна); пусто - доски у проекта нет. clock - формат
 * часов IDE: срок со временем телефон пишет так же, как окно.
 */
export type TrackerBoardWire = { projects: TrackerProjectWire[]; clock: ClockFormatWire }

/** Где карточка лежит: проект трекера, поток и колонка - названиями. */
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
  scenario: { name: string | null } | null
  clock: ClockFormatWire
}

/** Открытая задача доски какого-то проекта машины: чей проект (ключ) и где на доске. */
export type TrackerTaskWire = TrackerCardSummaryWire & {
  projectKey: string
  place: TrackerPlaceWire
}

/** Открытые задачи всех досок; cut - не все влезли в кадр (ушли без срока и поздние). */
export type TrackerTasksWire = { tasks: TrackerTaskWire[]; cut: boolean; clock: ClockFormatWire }

/**
 * Версии календаря и трекера в списке машины: растут с каждой переменой. Телефон перечитывает
 * открытый экран, когда номер сменился, - без подписки и без кнопки «обновить».
 */
export type PlanningRevisions = { calendar: number; tracker: number }
