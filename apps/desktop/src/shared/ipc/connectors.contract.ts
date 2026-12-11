import type { ConnectorAvailability } from '../connector-availability'
import type { GenerateConnectorRequest } from '../connector-spec'
import type {
  AgentApp,
  OutsideCopy,
  ImportOutcome,
  ConnectorsState,
  ImportCandidate,
  AddToTypeRequest,
  GoogleAppOutcome,
  UpdateTypeRequest,
  ConnectorInProject,
  AddConnectorOutcome,
  AddConnectorRequest,
} from '../connectors'
import type { FeedPatch, ConversationFeed } from '../conversation-feed'

type ConnectorRequest = { id: string }

type AiJobRequest = { id: string }

/**
 * Часть контракта (contract.ts) про коннекторы к приложениям (ADR 0028). Состояние целиком
 * у главного процесса: каждый ответ - новое состояние, а вход, который кончился в
 * браузере, приходит событием.
 */
export type ConnectorsInvokeContract = {
  'connectors:get': { request: void; response: ConnectorsState }
  'connectors:add': { request: AddConnectorRequest; response: AddConnectorOutcome }
  'connectors:remove': { request: ConnectorRequest; response: ConnectorsState }
  /** Ещё одно подключение своего типа «несколько раз» (ADR 0034). */
  'connectors:addToType': { request: AddToTypeRequest; response: AddConnectorOutcome }
  /** Свой тип из каталога - вместе с его подключениями. */
  'connectors:removeType': { request: { typeId: string }; response: ConnectorsState }
  /** Имя своего типа и «несколько раз»; имена серверов остаются. */
  'connectors:updateType': { request: UpdateTypeRequest; response: ConnectorsState }
  /** Открыть браузер для входа. Ответ - сразу, со статусом signing-in; итог - событием. */
  'connectors:signIn': { request: ConnectorRequest; response: ConnectorsState }
  'connectors:cancelSignIn': { request: ConnectorRequest; response: ConnectorsState }
  /** Забыть вход: токены удаляются, коннектор остаётся. */
  'connectors:signOut': { request: ConnectorRequest; response: ConnectorsState }
  'connectors:setEnabled': {
    request: ConnectorRequest & { enabled: boolean }
    response: ConnectorsState
  }
  'connectors:setToolEnabled': {
    request: ConnectorRequest & { tool: string; enabled: boolean }
    response: ConnectorsState
  }
  /** Перечитать инструменты у сервиса; пометка «вход пропал» снимается, если ключ ожил. */
  'connectors:refresh': { request: ConnectorRequest; response: ConnectorsState }
  /** Новый ключ своего MCP с входом по ключу. */
  'connectors:setToken': {
    request: ConnectorRequest & { token: string }
    response: ConnectorsState
  }
  /**
   * Описание человека: что это за коннектор. Модель получает его в пояснении сервера -
   * живые разговоры переподключают сервер и видят новое.
   */
  'connectors:setDescription': {
    request: ConnectorRequest & { description: string }
    response: ConnectorsState
  }
  /**
   * Свои алиасы коннектора (ADR 0152). Пустые, повторы, длинные и уже чужие главный процесс
   * отбрасывает; модель получает алиасы в пояснении сервера, как описание.
   */
  'connectors:setAliases': {
    request: ConnectorRequest & { aliases: string[] }
    response: ConnectorsState
  }
  /**
   * Инструкции модели и профиль Chrome коннектора в проекте (ADR 0053): пустое - стереть. Живые
   * разговоры переподключают сервер и видят новое, как с описанием.
   */
  'connectors:setInProject': {
    request: ConnectorRequest & { projectPath: string; settings: ConnectorInProject }
    response: ConnectorsState
  }
  /** В каких проектах коннектор виден: процессы затронутых проектов перезапускаются. */
  'connectors:setAvailability': {
    request: ConnectorRequest & { availability: ConnectorAvailability }
    response: ConnectorsState
  }
  /** MCP-серверы из конфига Claude Code, которые можно перенести коннекторами. */
  'connectors:importCandidates': { request: void; response: ImportCandidate[] }
  'connectors:import': { request: { keys: string[] }; response: ImportOutcome }
  /**
   * Новая работа ИИ над коннектором (ADR 0050): разговор с ИИ, который ищет, чем подключить
   * сервис (минуты). Ответ - сразу, с работой в aiJobs; ход работы - событиями.
   */
  'connectors:startAiJob': { request: GenerateConnectorRequest; response: ConnectorsState }
  /** Слова человека ИИ: посреди хода ИИ подхватит их, после - начнёт новый ход. */
  'connectors:tellAiJob': { request: AiJobRequest & { text: string }; response: ConnectorsState }
  /** Остановить идущий ход; разговор остаётся, ему можно написать снова. */
  'connectors:stopAiJob': { request: AiJobRequest; response: ConnectorsState }
  /** Забыть работу: коннектор добавлен или больше не нужен. Идущий ход гасится. */
  'connectors:removeAiJob': { request: AiJobRequest; response: ConnectorsState }
  /**
   * Лента разговора работы - последние сообщения; earlier - ещё страница выше. Работы нет -
   * null. Дальше лента меняется событием connectors:aiJobPatch.
   */
  'connectors:aiJobFeed': {
    request: AiJobRequest & { earlier: boolean }
    response: ConversationFeed | null
  }
  /** Системный выбор файла клиента OAuth, скачанного из Google Cloud Console. */
  'connectors:importGoogleApp': { request: void; response: GoogleAppOutcome }
  'connectors:forgetGoogleApp': { request: void; response: ConnectorsState }
  /** Приложения ИИ на этом Mac, которым можно отдать настройку в браузере (Claude, Codex). */
  'connectors:agentApps': { request: void; response: AgentApp[] }
  /**
   * Новый разговор в приложении ИИ с промптом в поле ввода, отправляет человек. Нет
   * приложения или macOS его не открыла - false.
   */
  'connectors:openInAgentApp': { request: { app: AgentApp; prompt: string }; response: boolean }
  /**
   * Открыть в браузере создание Slack app с готовым описанием: адрес возврата и разрешения
   * Slack MCP уже вписаны. Браузер не открылся - false.
   */
  'connectors:createSlackApp': { request: void; response: boolean }
  /**
   * Показать в Finder папку расширения браузера для ИИ (ADR 0040) - её человек выбирает в
   * «Load unpacked». Моста ещё нет - false.
   */
  'connectors:revealBrowserExtension': { request: void; response: boolean }
  /**
   * Открыть chrome://extensions в Google Chrome. Chrome нет или macOS не открыла - false:
   * окно копирует адрес, человек вставляет его сам.
   */
  'connectors:openBrowserExtensions': { request: void; response: boolean }
  /**
   * Открыть «Полный доступ к диску» в настройках macOS: без него IDE не прочтёт имена профилей
   * Chrome (ADR 0052). Не macOS или настройки не открылись - false.
   */
  'connectors:openDiskAccess': { request: void; response: boolean }
  /**
   * Перезапустить браузер без плашки отладчика (ADR 0180): pid - его главный процесс из
   * состояния Browser. Ход перезапуска и сбой - в состоянии, событием.
   */
  'connectors:restartBrowser': { request: { pid: number }; response: ConnectorsState }
  /** Не ждать выхода браузера и не запускать его снова. */
  'connectors:cancelBrowserRestart': { request: void; response: ConnectorsState }
  /** Вход в IDE снаружи (ADR 0090): включить или выключить сервер на постоянном порту. */
  'connectors:setOutside': { request: { enabled: boolean }; response: ConnectorsState }
  /**
   * Положить в буфер обмена настройку для чужого клиента с ключом. Ключ окну не уходит: текст
   * пишет главный процесс. Ключа не сохранить (нет шифрования) - false.
   */
  'connectors:copyOutside': { request: { what: OutsideCopy }; response: boolean }
  /** Новый ключ входа снаружи: клиенты со старым больше не войдут. */
  'connectors:renewOutsideKey': { request: void; response: ConnectorsState }
}

export type ConnectorsEventContract = {
  'connectors:state': ConnectorsState
  /** Изменения ленты разговора работы ИИ - пачкой, как у панели Claude Code. */
  'connectors:aiJobPatch': { jobId: string; patch: FeedPatch }
  /** Готовое от ИИ IDE добавила сама (ADR 0086): работы больше нет, есть коннектор. */
  'connectors:aiJobAdded': { jobId: string; connectorId: string }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const CONNECTORS_CHANNELS = {
  'connectors:get': true,
  'connectors:add': true,
  'connectors:remove': true,
  'connectors:addToType': true,
  'connectors:removeType': true,
  'connectors:updateType': true,
  'connectors:signIn': true,
  'connectors:cancelSignIn': true,
  'connectors:signOut': true,
  'connectors:setEnabled': true,
  'connectors:setToolEnabled': true,
  'connectors:refresh': true,
  'connectors:setToken': true,
  'connectors:setDescription': true,
  'connectors:setAliases': true,
  'connectors:setInProject': true,
  'connectors:setAvailability': true,
  'connectors:importCandidates': true,
  'connectors:import': true,
  'connectors:startAiJob': true,
  'connectors:tellAiJob': true,
  'connectors:stopAiJob': true,
  'connectors:removeAiJob': true,
  'connectors:aiJobFeed': true,
  'connectors:importGoogleApp': true,
  'connectors:forgetGoogleApp': true,
  'connectors:agentApps': true,
  'connectors:openInAgentApp': true,
  'connectors:createSlackApp': true,
  'connectors:revealBrowserExtension': true,
  'connectors:openBrowserExtensions': true,
  'connectors:openDiskAccess': true,
  'connectors:restartBrowser': true,
  'connectors:cancelBrowserRestart': true,
  'connectors:setOutside': true,
  'connectors:copyOutside': true,
  'connectors:renewOutsideKey': true,
} satisfies Record<keyof ConnectorsInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const CONNECTORS_EVENTS = {
  'connectors:state': true,
  'connectors:aiJobPatch': true,
  'connectors:aiJobAdded': true,
} satisfies Record<keyof ConnectorsEventContract, true>
