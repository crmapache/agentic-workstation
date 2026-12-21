import type { PictureView } from '../message-draft'
import type {
  TrackerOp,
  TrackerBoard,
  TrackerOutcome,
  TrackerSendOutcome,
  TrackerSendRequest,
} from '../tracker'
import type { TrackerComment, TrackerStagedFile } from '../tracker-comments'
import type { TrackerSearchResult } from '../tracker-search'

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
  /** Правка доски; ответ - новая доска или код отказа. */
  'tracker:apply': { request: ProjectRequest & { op: TrackerOp }; response: TrackerOutcome }
  /** Отправить группу или карточку в очередь сценариев. */
  'tracker:send': {
    request: ProjectRequest & TrackerSendRequest
    response: TrackerSendOutcome
  }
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
   * Открыть окно карточки (кнопка уведомления, ADR 0243): проект уже вкладкой, окну - вид
   * трекера, вкладка проекта трекера и сама карточка.
   */
  'tracker:reveal': { projectPath: string; trackerProjectId: string; cardId: string }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const TRACKER_CHANNELS = {
  'tracker:board': true,
  'tracker:apply': true,
  'tracker:send': true,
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
  'tracker:reveal': true,
} satisfies Record<keyof TrackerEventContract, true>
