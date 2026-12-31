import type { PictureView } from '../message-draft'
import type {
  TrackerOp,
  TrackerBoard,
  TrackerOutcome,
  TrackerSendOutcome,
  TrackerSendRequest,
} from '../tracker'
import type { NumberedCard } from '../tracker-card-numbers'
import type { TrackerComment, TrackerStagedFile } from '../tracker-comments'
import type { TrackerSearchResult } from '../tracker-search'
import type { TrackerSorted, TrackerSorting } from '../tracker-sort'
import type { PlacedSpot } from '../tracker-spot'

type ProjectRequest = { projectId: string }

/** Положенные в папку трекера файлы и сколько не легло (нет такого, папка, больше 50 МБ). */
export type TrackerStaged = { files: TrackerStagedFile[]; refused: number }

type FileRequest = ProjectRequest & { fileId: string }

/**
 * Часть контракта (contract.ts) про трекер задач (ADR 0101); облако - cloud.contract.ts.
 * Правила - .claude/rules/ipc-contract.md.
 */
export type TrackerInvokeContract = {
  /** Доска открытого проекта; первый взгляд заводит её, если её ещё не было. */
  'tracker:board': { request: ProjectRequest; response: TrackerBoard }
  /**
   * Карточки доски с номерами (ADR 0313): по ним «#702» в чате становится ссылкой. Доску, в отличие
   * от tracker:board, не заводит: чат есть и у проекта, где трекер не открывали.
   */
  'tracker:cardNumbers': { request: ProjectRequest; response: NumberedCard[] }
  /**
   * Карточка или группа из адреса в чате (ADR 0317), с любой доски этого компьютера; null - её нет или
   * её лист в архиве. Доску не заводит.
   */
  'tracker:spot': { request: ProjectRequest & { id: string }; response: PlacedSpot | null }
  /** Показать её на доске её проекта: он встаёт вкладкой, дальше - событие tracker:pointed. */
  'tracker:pointOut': { request: ProjectRequest & { id: string }; response: void }
  /** Правка доски; ответ - новая доска или код отказа. */
  'tracker:apply': { request: ProjectRequest & { op: TrackerOp }; response: TrackerOutcome }
  /** Отправить группу или карточку в очередь сценариев. */
  'tracker:send': {
    request: ProjectRequest & TrackerSendRequest
    response: TrackerSendOutcome
  }
  /**
   * Отсортировать задачи группы ИИ (ADR 0275): уходит в фон, ответ - сортировки всех проектов с
   * новой. Порядок встаёт сам (tracker:changed), итог - событием tracker:sorted.
   */
  'tracker:sort': { request: ProjectRequest & { groupId: string }; response: TrackerSorting[] }
  /** Сортировки, которые идут или отказали, - всех проектов. */
  'tracker:sortings': { request: void; response: TrackerSorting[] }
  /** Повторить отказавшую. */
  'tracker:retrySort': { request: { sortingId: string }; response: TrackerSorting[] }
  /** Отменить идущую или убрать отказ. */
  'tracker:dropSort': { request: { sortingId: string }; response: TrackerSorting[] }
  /**
   * Лог карточки (ADR 0236) по времени; null - на доске проекта такой карточки нет. Перечитывается
   * на каждое tracker:changed: комментарии в доску не входят.
   */
  'tracker:comments': {
    request: ProjectRequest & { cardId: string }
    response: TrackerComment[] | null
  }
  /**
   * Карточки доски по номеру и словам (ADR 0264), лучшие сверху. Ищет главный процесс:
   * комментариев у окна нет.
   */
  'tracker:search': {
    request: ProjectRequest & { query: string }
    response: TrackerSearchResult
  }
  /**
   * Выбрать файлы системным окном и положить их в папку трекера; отмена - пусто. max - сколько ещё
   * влезает в комментарий: лишнее не копируется и считается отказом.
   */
  'tracker:pickFiles': { request: { max: number }; response: TrackerStaged }
  /** Убрать положенные, но не приложенные файлы: крестик на плашке, закрытое поле. */
  'tracker:discardStaged': { request: { ids: string[] }; response: void }
  /** Положить в папку трекера файлы, брошенные в комментарий (пути от pathForFile). */
  'tracker:stagePaths': { request: { paths: string[] }; response: TrackerStaged }
  /** Положить вставленное из буфера (base64): у скриншота из буфера пути нет. */
  'tracker:stagePasted': {
    request: { name: string; data: string }
    response: TrackerStagedFile | null
  }
  /** Картинка файла комментария: превью или целиком; скачивает из облака, если её здесь нет. */
  'tracker:filePreview': { request: FileRequest & { whole: boolean }; response: PictureView | null }
  /** Открыть файл своей программой или показать в Finder (reveal); false - не достать. */
  'tracker:openFile': { request: FileRequest & { reveal: boolean }; response: boolean }
}

export type TrackerEventContract = {
  /** Доска проекта поменялась: своя правка, облако, ИИ или очередь сценариев. */
  'tracker:changed': TrackerBoard
  /**
   * Что-то в трекере поменялось - на любой доске, и на той, что окно не открывало: tracker:changed идёт
   * только об открытых. Номера карточек для чата (tracker:cardNumbers) перечитываются по нему.
   */
  'tracker:touched': void
  /** Сортировка ИИ началась, отказала, отменена или кончилась: все нынешние. */
  'tracker:sortingsChanged': TrackerSorting[]
  /** Группа отсортирована: почему так и чем вернуть прежний порядок. */
  'tracker:sorted': TrackerSorted
  /**
   * Открыть окно карточки (кнопка уведомления, ADR 0243): проект уже вкладкой, окну - вид
   * трекера, вкладка проекта трекера и сама карточка.
   */
  'tracker:reveal': { projectPath: string; listId: string; cardId: string }
  /**
   * Показать карточку или группу на доске, обводкой и без окна (адрес в чате, ADR 0317): проект уже
   * вкладкой.
   */
  'tracker:pointed': { projectPath: string; listId: string; id: string }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const TRACKER_CHANNELS = {
  'tracker:board': true,
  'tracker:cardNumbers': true,
  'tracker:spot': true,
  'tracker:pointOut': true,
  'tracker:apply': true,
  'tracker:send': true,
  'tracker:sort': true,
  'tracker:sortings': true,
  'tracker:retrySort': true,
  'tracker:dropSort': true,
  'tracker:comments': true,
  'tracker:search': true,
  'tracker:pickFiles': true,
  'tracker:stagePaths': true,
  'tracker:discardStaged': true,
  'tracker:stagePasted': true,
  'tracker:filePreview': true,
  'tracker:openFile': true,
} satisfies Record<keyof TrackerInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const TRACKER_EVENTS = {
  'tracker:changed': true,
  'tracker:touched': true,
  'tracker:sortingsChanged': true,
  'tracker:sorted': true,
  'tracker:reveal': true,
  'tracker:pointed': true,
} satisfies Record<keyof TrackerEventContract, true>
