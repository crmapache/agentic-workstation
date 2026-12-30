import type {
  ArtifactCard,
  ArtifactAccess,
  ArtifactVersion,
  ArtifactShareOutcome,
} from '@shared/artifacts'
import type { CalendarState } from '@shared/calendar'
import type { CalendarMeeting, CalendarOverlap } from '@shared/calendar-overlaps'
import type {
  TrackerOp,
  TrackerBoard,
  TrackerOutcome,
  TrackerSendOutcome,
  TrackerSendRequest,
} from '@shared/tracker'
import type { TrackerAuthor, TrackerComment } from '@shared/tracker-comments'
import type { WorkspaceState } from '@shared/workspace'

import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'

import type { SaveOutcome, SaveRequest } from '../artifacts/artifact-service'
import type { CommentAi } from '../artifacts/artifact-threads'
import type { CanvasCheck, CanvasOutcome, CanvasRequest } from '../artifacts/canvas-desk'
import type { LabReport } from '../artifacts/canvas-visit'
import type { FoundMeeting } from '../calendar/calendar-lookup'
import type { HarnessService } from '../harness/harness-service'
import type { TaskService } from '../tasks/task-service'
import type { StagedPaths } from '../tracker/tracker-file-desk'
import type { TrackerPlace } from '../tracker/tracker-spaces'
import type { UpdateService } from '../updates/update-service'
import { ArgumentError } from '../connectors/kinds/native-tools'
import type { ScenariosPort, ConversationsPort } from '../remote/bridge/bridge-ports'

/** Проекты IDE: вкладки и недавние, открыть папку вкладкой. */
export type ProjectsPort = {
  state: () => WorkspaceState
  open: (rootPath: string) => Promise<WorkspaceState>
}

/** Задания по расписанию и поручения (ADR 0069, 0080) - те же методы, что у каналов tasks:*. */
export type TasksPort = Pick<
  TaskService,
  | 'view'
  | 'task'
  | 'run'
  | 'save'
  | 'remove'
  | 'setEnabled'
  | 'skipNext'
  | 'runNow'
  | 'stop'
  | 'tell'
  | 'wake'
>

/**
 * Трекер задач (ADR 0101): доска проекта IDE, правка одним действием и отправка карточек в
 * очередь сценариев - те же методы, что у каналов tracker:*.
 */
export type TrackerPort = {
  board: (place: TrackerPlace) => Promise<TrackerBoard>
  /** author - ИИ, чей разговор позвал инструмент: им подписан комментарий (ADR 0236). */
  apply: (place: TrackerPlace, op: TrackerOp, author?: TrackerAuthor) => Promise<TrackerOutcome>
  /** Лог карточки (ADR 0236); null - на доске такой карточки нет. */
  comments: (place: TrackerPlace, cardId: string) => Promise<TrackerComment[] | null>
  /** Положить файлы с диска в папку трекера: их id уходят в comment.create. */
  stagePaths: (paths: readonly string[]) => Promise<StagedPaths>
  /** Убрать положенные, но не приложенные файлы: правка отказала. */
  discardStaged: (ids: readonly string[]) => Promise<void>
  /** Путь файла комментария на этом компьютере (скачанного из облака); null - не достать. */
  localPath: (place: TrackerPlace, fileId: string) => Promise<string | null>
  send: (place: TrackerPlace, request: TrackerSendRequest) => Promise<TrackerSendOutcome>
  /** Пути проектов, на чьей доске лежит запись; доски никому не заводит. */
  pathsOf: (id: string) => string[]
  /** id живой карточки с номером (ADR 0229); null - такой нет. */
  cardByNumber: (number: number) => string | null
}

/**
 * Что инструменты самой IDE (ADR 0090) берут у неё - публичные действия сервисов, которыми
 * пользуются окно и телефон Remote Control. Сценарии и разговоры - теми же портами, что у моста
 * телефона: оба - управление IDE извне окна, и правила у них одни.
 */
/**
 * Сценарии для коннектора самой IDE - ровно то, что зовут его инструменты. Сужение по проектам
 * (workstation-scope.ts) оборачивает каждый метод этого типа: новый метод без обёртки не соберётся.
 */
export type ScopedScenariosPort = Pick<
  ScenariosPort,
  | 'queuesView'
  | 'start'
  | 'act'
  | 'run'
  | 'control'
  | 'answer'
  | 'tell'
  | 'carryOn'
  | 'shelves'
  | 'fetch'
  | 'delete'
  | 'save'
  | 'schedule'
  | 'unschedule'
>

/** Панель провайдера для коннектора самой IDE - то, что зовут его инструменты; сужение - так же. */
export type PanelPort = Pick<
  ConversationsPort,
  | 'provider'
  | 'info'
  | 'getState'
  | 'getFeed'
  | 'send'
  | 'enqueue'
  | 'interrupt'
  | 'history'
  | 'openHistory'
  | 'newConversation'
  | 'newTabMode'
>

export type WorkstationPorts = {
  projects: ProjectsPort
  scenarios: ScopedScenariosPort
  tasks: TasksPort
  tracker: TrackerPort
  /** Панели провайдеров по порядку: первой - Claude Code. */
  panels: () => readonly PanelPort[]
  /** Календарь звонков (ADR 0114): на всю IDE, не на проект. */
  calendar: () => CalendarPort | null
  /** Обновление самой IDE (ADR 0182): проверить выпуск сейчас, не дожидаясь таймера. */
  updates: UpdatesPort
  /** Харнесс провайдеров проекта (ADR 0185): то же, что на виде Harness. */
  harness: () => HarnessPort | null
  /** Артефакты IDE (ADR 0278): страницы, их комментарии и доступ. */
  artifacts: () => ArtifactsPort
}

/**
 * Прочитанный артефакт: страница - файлом, который агент правит, и картинками, которые можно посмотреть; холст
 * (ADR 0315) - папкой страницы и папкой исходников, если его собирали.
 */
export type ReadArtifact =
  | {
      kind: 'page'
      version: string
      file: string
      pictures: { src: string; name: string; path: string }[]
    }
  | { kind: 'canvas'; version: string; folder: string; source: string | null }

/**
 * Артефакты для ИИ в разговорах. Человек подтверждает системным окном всё, что увидят другие: ссылку
 * для всех и ответ гостю.
 */
export type ArtifactsPort = {
  has: (id: string) => boolean
  /** Страница в корзине (ADR 0285): человек её убрал, вернуть может только он. */
  isTrashed: (id: string) => boolean
  /** Папка проекта, чья это страница (ADR 0282); null - её сделали мимо IDE. */
  projectOf: (id: string) => string | null
  card: (id: string) => ArtifactCard | null
  /** Полка: одного проекта или вся (null). */
  list: (projectPath: string | null) => Promise<ArtifactCard[]>
  save: (request: SaveRequest) => Promise<SaveOutcome>
  /** Черновик холста глазами: снимки, ошибки, что вылезло за край. Ничего не сохраняет. */
  checkCanvas: (request: CanvasCheck) => Promise<LabReport>
  saveCanvas: (request: CanvasRequest) => Promise<CanvasOutcome>
  versions: (id: string) => ArtifactVersion[]
  /** version - прежняя версия, null - показанная. null в ответе - байтов пока нет на этом компьютере. */
  read: (id: string, version: string | null) => Promise<ReadArtifact | null>
  threads: (id: string) => Thread[]
  /**
   * ai - кто отвечает: им подписан ответ (ADR 0291); null - ответ от имени человека, без пометки ИИ
   * (ADR 0304). false - человек ответ не подтвердил.
   */
  reply: (
    id: string,
    threadId: string,
    text: string,
    resolve: boolean,
    ai: CommentAi | null,
  ) => Promise<boolean>
  share: (id: string, access: ArtifactAccess) => Promise<ArtifactShareOutcome>
}

/** Харнесс для ИИ в разговорах: состояние проекта со свежим сканом и карточками из кэша. */
export type HarnessPort = Pick<HarnessService, 'state'>

/** Обновление IDE для ИИ: какая версия стоит и проверка новой. */
export type UpdatesPort = Pick<UpdateService, 'currentVersion' | 'check'>

/** Календарь звонков для ИИ в разговорах: звонки, накладки, синк. */
export type CalendarPort = {
  state: () => CalendarState
  meetingsIn: (
    from: number,
    to: number,
  ) => { meetings: CalendarMeeting[]; overlaps: CalendarOverlap[] }
  /** Встреча по ключу события из ссылки (ADR 0258); её больше нет - null. */
  meetingOf: (key: string) => FoundMeeting | null
  /** Запустить синк; ответ - сколько источников встало. */
  sync: (withAi: boolean) => number
}

/**
 * Связь коннектора Agentic Workstation с IDE: коннекторы поднимаются раньше сценариев, заданий
 * и панелей-исполнителей, поэтому порты встают сюда позже, а на выходе из IDE снимаются первыми.
 * Нет портов - инструмент говорит модели подождать.
 */
export class WorkstationLink {
  ports: WorkstationPorts | null = null

  get ready(): WorkstationPorts {
    if (!this.ports)
      throw new ArgumentError('The IDE is starting or closing. Try again in a moment.')

    return this.ports
  }
}
