import type { QueueHours, QueueTarget, QueueItemState } from './scenario-queues'
import type { ScenarioCode, ScenarioScope } from './scenarios'
import type { TrackerChecks, TrackerCommentOp } from './tracker-comments'

/**
 * Трекер задач (ADR 0101): у каждого проекта IDE своя доска - проекты трекера вкладками, в них
 * потоки, в потоке группы колонками по порядку работы, в группе задачи сверху вниз. Задача может
 * ждать другие задачи доски (ADR 0230): пока они не сделаны, она недоступна. Доска хранится у IDE и
 * синхронизируется с облаком шифром (ADR 0102). Здесь - то, что видит окно и инструменты MCP.
 */

/** Приоритет как в Todoist: 1 - самый срочный, 4 - без приоритета. */
export type TrackerPriority = 1 | 2 | 3 | 4

export const TRACKER_PRIORITIES: readonly TrackerPriority[] = [1, 2, 3, 4]

/** Срок без пояса: дата `YYYY-MM-DD` и, если есть, время `HH:MM` - местные там, где смотрят. */
export type TrackerDue = { date: string; time: string | null }

/** Единица повтора: каждые N дней, недель, месяцев или лет. */
export type TrackerRepeatUnit = 'day' | 'week' | 'month' | 'year'

export const TRACKER_REPEAT_UNITS: readonly TrackerRepeatUnit[] = ['day', 'week', 'month', 'year']

/** Больше этого повтор не растягивается: «раз в 999 дней» - уже не расписание. */
export const TRACKER_REPEAT_MAX = 999

/**
 * Повтор карточки, как в Todoist (ADR 0103): сделанная повторяющаяся карточка не гаснет, а
 * переезжает на следующий день правила. every - через сколько единиц; weekdays - дни недельного
 * повтора (1 - понедельник … 7 - воскресенье), у других единиц пусто; start - день, от которого
 * идёт расписание: число месяца, день года и чётность недель берутся от него, поэтому разовый
 * перенос срока правило не сбивает. fromDone - следующий раз считается от дня выполнения, а не
 * по расписанию («every!» в Todoist).
 */
export type TrackerRepeat = {
  every: number
  unit: TrackerRepeatUnit
  weekdays: number[]
  start: string
  fromDone: boolean
}

/** Сколько живёт проект трекера в архиве до удаления. */
export const TRACKER_ARCHIVE_DAYS = 30

/**
 * Потолки полей: заголовок - строка, описание - заметка, задач, которых карточка ждёт, - не
 * больше 50 (больше - уже не зависимость, а свалка), обстоятельств словами - не больше 20, каждое -
 * строка (obstacle).
 */
export const TRACKER_LIMITS = {
  title: 300,
  subtitle: 300,
  description: 20_000,
  blockers: 50,
  obstacles: 20,
  obstacle: 300,
} as const

/**
 * Сценарий карточки: какой сценарий и чем заполнить его поля. В значениях полей - подстановки
 * `{{card}}` (заголовок, подзаголовок, описание и лог вместе), `{{title}}`, `{{subtitle}}`,
 * `{{description}}`, `{{comments}}` (лог, ADR 0236): они раскрываются при отправке, так что правка
 * карточки после привязки не теряется. provider null - исполнитель, которого выбрал сам сценарий.
 */
export type TrackerScenario = {
  scenarioId: string
  scope: ScenarioScope
  provider: string | null
  inputs: Record<string, string>
}

/** Подстановки полей карточки в значениях полей сценария. */
export const TRACKER_PLACEHOLDERS = [
  'card',
  'title',
  'subtitle',
  'description',
  'comments',
] as const

/**
 * Карточка в очереди сценариев на этом компьютере: состояние элемента очереди; refused - очередь
 * отказалась его запускать и ждёт человека (нет CLI), gone - элемент убрали
 * из очереди или очередь закрыли.
 */
export type TrackerRunState = QueueItemState | 'refused' | 'gone'

export type TrackerCardRun = {
  queueId: string
  itemId: string
  state: TrackerRunState
  sentAt: number
}

/** Карточка стоит в очереди (ждёт, идёт или очередь ждёт человека): второй раз её не шлют. */
export const isInQueue = (run: TrackerCardRun | null): boolean =>
  run?.state === 'waiting' || run?.state === 'running' || run?.state === 'refused'

/**
 * Почему карточка закрыта на правку (ADR 0110): run - её сценарий на нынешний срок стоит в
 * очереди, идёт или на паузе; done - сценарий её выполнил. Сценарий, его поля и срок у такой
 * карточки уже ушли в прогон, а у выполненной разошлись бы с тем, что сделано.
 */
export type TrackerLock = 'run' | 'done'

/**
 * Что закрытая карточка ещё принимает: свой текст (ADR 0215) и отметки «в работе» и «сделано».
 * Текст ждущей в очереди доезжает до её элемента и раскрывается в ответы сценария заново; начатый
 * прогон взял прежний, и правка остаётся подписью карточки.
 */
export const TRACKER_LOCK_OPEN: readonly (keyof TrackerCardFields)[] = [
  'title',
  'subtitle',
  'description',
  'doing',
  'done',
]

/**
 * Закрыта ли карточка в форме: выполненную сценарием открывает снятая отметка «сделано» той же
 * правкой - так же решает главный процесс.
 */
export const isLockedWith = (lock: TrackerLock | null, done: boolean): boolean =>
  lock === 'run' || (lock === 'done' && done)

/**
 * Обстоятельство, которого карточка ждёт, - словами, а не карточкой (ADR 0274): ответ человека,
 * релиз, доступ. done - случилось, ждать его больше не надо. id - свой у каждого: правки двух машин
 * сливаются по обстоятельству; пустой id - новое (или то же по тексту, если такое уже есть).
 */
export type TrackerObstacle = { id: string; text: string; done: boolean }

/**
 * Поля карточки, которые правит человек или ИИ. doing - карточка в работе (ADR 0158): ставят
 * руками или просьбой к ИИ, «сделано» её снимает, а отметка «в работе» у сделанной открывает её
 * снова - одна карточка не бывает и в работе, и сделанной. blockedBy - задачи этой доски, которых
 * карточка ждёт (ADR 0230): правка присылает список целиком; obstacles - чего ещё она ждёт, словами
 * (ADR 0274), тоже списком целиком. autoRun - запускать сценарий карточки в
 * срок на этом компьютере (ADR 0103): отметка живёт только здесь и в облако не уходит, иначе один
 * срок запустил бы прогон на каждом компьютере.
 */
export type TrackerCardFields = {
  title: string
  subtitle: string
  description: string
  due: TrackerDue | null
  repeat: TrackerRepeat | null
  priority: TrackerPriority
  doing: boolean
  done: boolean
  scenario: TrackerScenario | null
  blockedBy: string[]
  obstacles: TrackerObstacle[]
  autoRun: boolean
}

/**
 * Связанная карточка - та, которую карточка ждёт, или та, что ждёт её (ADR 0230): номер и заголовок
 * для подписи и done - у той, которую ждут, «её уже можно не ждать» (сделана или прошла её круг).
 */
export type TrackerCardRef = { id: string; number: number | null; title: string; done: boolean }

/**
 * Та, которую карточка ждёт. queueId - очередь этого компьютера, где стоит её сценарий на нынешний
 * круг: ждущая может встать туда же за ней (queuePlan); null - ни в какой очереди её не сделают.
 */
export type TrackerBlocker = TrackerCardRef & { queueId: string | null }

export type TrackerCard = TrackerCardFields & {
  id: string
  /**
   * Номер карточки (ADR 0229): один счёт на все проекты аккаунта, не меняется и не повторяется.
   * null - номер ещё не выдан: карточку завела прежняя версия IDE, а сверки с облаком пока не было.
   */
  number: number | null
  doneAt: number | null
  /** Прогон по карточке на этом компьютере; null - не отправлялась или давно. */
  run: TrackerCardRun | null
  /** Почему запуск в срок не поставил карточку в очередь; null - не отказывал. */
  autoRunFailure: TrackerSendCode | null
  /** На нынешний срок карточка уже уходила сама: до следующего срока запуска не будет. */
  autoRunSent: boolean
  /** Закрыта на правку, кроме текста и отметок: почему; null - открыта. */
  lock: TrackerLock | null
  /** Кого ждёт, по порядку blockedBy: живые карточки (удалённая ждать перестаёт). */
  blockers: TrackerBlocker[]
  /**
   * Ждёт: не сделана, а хоть одну из blockers ещё нельзя не ждать или хоть одно из obstacles ещё не
   * случилось. Галочки и очереди нет.
   */
  blocked: boolean
  /** Кто ждёт её - живые карточки, у которых она в blockedBy. */
  unblocks: TrackerCardRef[]
  /**
   * Сколько у неё комментариев (ADR 0236). Сами комментарии в доску не входят - их бывают сотни,
   * а доска уходит в окно целиком на каждую правку; окно и модель читают их по карточке.
   */
  comments: number
  /**
   * Открытые комментарии-пункты (ADR 0237): сколько и ближайший срок проверки. Срок карточки -
   * свой (срок всего дела), его пункты не трогают.
   */
  checks: TrackerChecks
}

/**
 * Группа - колонка задач. day - день колонки `YYYY-MM-DD`, когда группа стоит за день (поток
 * недели с колонками по дням): карточка, перенесённая в неё, получает этот день сроком (ADR 0181).
 */
export type TrackerGroup = {
  id: string
  title: string
  subtitle: string
  day: string | null
  tasks: TrackerCard[]
}

export type TrackerFlow = { id: string; title: string; subtitle: string; groups: TrackerGroup[] }

export type TrackerProject = {
  id: string
  title: string
  description: string
  flows: TrackerFlow[]
}

/** Проект в архиве: когда убран и когда удалится сам. */
export type TrackerArchived = {
  id: string
  title: string
  description: string
  archivedAt: number
  purgeAt: number
}

/** Доска проекта IDE. */
export type TrackerBoard = {
  projectPath: string
  projects: TrackerProject[]
  archived: TrackerArchived[]
}

/** Правка доски одним действием. beforeId - место «перед этим», null - в конец. */
export type TrackerOp =
  | { kind: 'project.create'; title: string; description?: string }
  | { kind: 'project.update'; id: string; title?: string; description?: string }
  | { kind: 'project.move'; id: string; beforeId: string | null }
  | { kind: 'project.archive'; id: string }
  | { kind: 'project.restore'; id: string }
  | { kind: 'project.purge'; id: string }
  | { kind: 'flow.create'; projectId: string; title: string; subtitle?: string }
  | { kind: 'flow.update'; id: string; title?: string; subtitle?: string }
  | { kind: 'flow.move'; id: string; projectId: string; beforeId: string | null }
  | { kind: 'flow.delete'; id: string }
  | {
      kind: 'group.create'
      flowId: string
      title: string
      subtitle?: string
      day?: string | null
    }
  | { kind: 'group.update'; id: string; title?: string; subtitle?: string; day?: string | null }
  | { kind: 'group.move'; id: string; flowId: string; beforeId: string | null }
  /**
   * Порядок задач группы целиком (сортировка ИИ, ADR 0275): order - id карточек сверху вниз. Задача
   * группы, которой в order нет (добавили, пока сортировали), остаётся за ними.
   */
  | { kind: 'group.sort'; id: string; order: string[] }
  | { kind: 'group.delete'; id: string }
  | {
      kind: 'card.create'
      groupId: string
      beforeId?: string | null
      fields: Partial<TrackerCardFields> & { title: string }
    }
  | { kind: 'card.update'; id: string; fields: Partial<TrackerCardFields> }
  | { kind: 'card.move'; id: string; groupId: string; beforeId: string | null }
  | { kind: 'card.delete'; id: string }
  | TrackerCommentOp
  | { kind: 'undelete'; ids: string[] }

export type TrackerOpKind = TrackerOp['kind']

/** Почему правка не прошла: код для окна и слов MCP. */
export type TrackerCode =
  | 'notFound'
  | 'wrongBoard'
  | 'badTitle'
  | 'badDue'
  | 'badDay'
  | 'badRepeat'
  | 'badBlocker'
  | 'badObstacle'
  | 'blocked'
  | 'badScenario'
  | 'tooLong'
  | 'archived'
  | 'notArchived'
  | 'locked'
  | 'emptyComment'
  | 'badFile'
  | 'notOpen'

/**
 * Повторяющаяся карточка отмечена сделанной: срок ушёл на следующий день правила (due), undo -
 * правки, которые вернут как было (прежний срок и сделанные задачи, которые её ждали).
 */
export type TrackerRepeated = { cardId: string; due: TrackerDue; undo: TrackerOp[] }

/**
 * Итог правки: новая доска, id созданного и id удалённого этой правкой (для «Undo» - они же
 * уходят в undelete), сдвиг повторяющейся карточки.
 */
export type TrackerOutcome =
  | {
      ok: true
      board: TrackerBoard
      created: string | null
      removed: string[]
      repeated: TrackerRepeated | null
    }
  | { ok: false; code: TrackerCode }

/**
 * Что отправить в очередь сценариев: группу (задачи сверху вниз, а та, которую ждут, - раньше
 * той, что её ждёт; выполненные, уже стоящие в очереди и ждущие то, что очередь не сделает,
 * пропускаются, без сценария - идут пометкой) или одну карточку. hours - рабочие часы новой
 * очереди (ADR 0074).
 */
export type TrackerSendRequest = {
  source: { kind: 'group'; groupId: string } | { kind: 'card'; cardId: string }
  target: QueueTarget
  hours?: QueueHours | null
}

export type TrackerSendCode =
  TrackerCode | ScenarioCode | 'nothingToSend' | 'noScenario' | 'alreadyQueued'

/** Итог отправки; при отказе cardId - карточка, на которой встали (null - до карточек). */
export type TrackerSendOutcome =
  /** sent - карточки, ушедшие запуском; placeholders - ушедшие пометками (без сценария). */
  | { ok: true; board: TrackerBoard; queueId: string; sent: string[]; placeholders: string[] }
  | { ok: false; code: TrackerSendCode; cardId: string | null }
