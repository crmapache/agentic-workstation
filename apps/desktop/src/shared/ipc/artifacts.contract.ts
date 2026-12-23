import type {
  ArtifactAsk,
  ArtifactAccess,
  ArtifactsState,
  ArtifactVersion,
  ArtifactShareOutcome,
} from '../artifacts'

/**
 * Часть контракта (contract.ts) про артефакты (ADR 0278). Содержание страницы сюда не едет: её
 * отдаёт фрейму главный процесс своим адресом. Правила - .claude/rules/ipc-contract.md.
 */
type ById = { id: string }

export type ArtifactsInvokeContract = {
  'artifacts:state': { request: void; response: ArtifactsState }
  /** Попросить страницу у ИИ в фоне: на полке встаёт плитка с отменой. */
  'artifacts:write': { request: ArtifactAsk; response: void }
  'artifacts:retryWriting': { request: ById; response: void }
  'artifacts:dropWriting': { request: ById; response: void }
  'artifacts:setPalette': { request: ById & { palette: string }; response: void }
  /** Копия страницы; null - её байтов пока нет на этом компьютере. */
  'artifacts:duplicate': { request: ById; response: string | null }
  'artifacts:remove': { request: { ids: string[] }; response: void }
  'artifacts:versions': { request: ById; response: ArtifactVersion[] }
  'artifacts:restore': { request: ById & { version: string }; response: boolean }
  'artifacts:share': {
    request: ById & { access: ArtifactAccess; guests: boolean }
    response: ArtifactShareOutcome
  }
  /** Отпустить правку агента к гостям: по ссылке - то же, что здесь. */
  'artifacts:updateLink': { request: ById; response: void }
  /** Ветки страницы (Thread кита): окно отдаёт их фрейму, само не читает. */
  'artifacts:threads': { request: ById; response: object[] }
  /** Действие над комментарием (CommentAct кита); false - не вышло, фрейм вернёт набранное. */
  'artifacts:comment': { request: ById & { act: object }; response: boolean }
  /** Комментарии открыли: чужие слова прочитаны. */
  'artifacts:seen': { request: ById; response: void }
  /** Сохранить файл страницы через системное окно; false - отменили или файла нет. */
  'artifacts:saveFile': {
    request: ById & { version: string; src: string; name: string }
    response: boolean
  }
}

export type ArtifactsEventContract = {
  'artifacts:changed': ArtifactsState
  /** Открыть страницу на виде: попросил агент или нажали в уведомлении. */
  'artifacts:reveal': { id: string; comments: boolean }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const ARTIFACTS_CHANNELS = {
  'artifacts:state': true,
  'artifacts:write': true,
  'artifacts:retryWriting': true,
  'artifacts:dropWriting': true,
  'artifacts:setPalette': true,
  'artifacts:duplicate': true,
  'artifacts:remove': true,
  'artifacts:versions': true,
  'artifacts:restore': true,
  'artifacts:share': true,
  'artifacts:updateLink': true,
  'artifacts:threads': true,
  'artifacts:comment': true,
  'artifacts:seen': true,
  'artifacts:saveFile': true,
} satisfies Record<keyof ArtifactsInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const ARTIFACTS_EVENTS = {
  'artifacts:changed': true,
  'artifacts:reveal': true,
} satisfies Record<keyof ArtifactsEventContract, true>
