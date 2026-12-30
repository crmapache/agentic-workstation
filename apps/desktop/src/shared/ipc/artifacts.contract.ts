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

/** Кусок окна IDE в его точках. */
export type ShotArea = { x: number; y: number; width: number; height: number }

export type ArtifactsInvokeContract = {
  'artifacts:state': { request: void; response: ArtifactsState }
  /** Попросить страницу у ИИ в фоне: на полке встаёт плитка с отменой. */
  'artifacts:write': { request: ArtifactAsk; response: void }
  'artifacts:retryWriting': { request: ById; response: void }
  'artifacts:dropWriting': { request: ById; response: void }
  /** Открыть страницу в её проекте: закрытый проект встаёт вкладкой. Дальше - событие reveal. */
  'artifacts:open': { request: ById; response: void }
  'artifacts:setPalette': { request: ById & { palette: string }; response: void }
  /** Копия страницы; null - её байтов пока нет на этом компьютере. */
  'artifacts:duplicate': { request: ById; response: string | null }
  /**
   * Открыть в браузере человека (ADR 0283): показанную версию (null) или ту, что он смотрит. false - байтов
   * страницы здесь ещё нет.
   */
  'artifacts:openInBrowser': { request: ById & { version: string | null }; response: boolean }
  /** Снимок холста для полки (ADR 0315) - data URL; null - его нет или он ещё на другом компьютере. */
  'artifacts:cover': { request: ById & { version: string }; response: string | null }
  /**
   * Картинка куска окна, где человек показал на элемент холста, - data URL. Прямоугольник - в точках окна; null -
   * он пустой или за краем.
   */
  'artifacts:shot': { request: ShotArea; response: string | null }
  /** В корзину, обратно на полку и навсегда (ADR 0285). */
  'artifacts:trash': { request: { ids: string[] }; response: void }
  'artifacts:untrash': { request: { ids: string[] }; response: void }
  'artifacts:erase': { request: { ids: string[] }; response: void }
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
  /**
   * Открыть страницу на виде: нажали в уведомлении или на карточке в чате чужого проекта. Её проект к
   * этой минуте активен; null - его нет на этом компьютере, страница открывается там, где человек.
   */
  'artifacts:reveal': { id: string; comments: boolean; projectPath: string | null }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const ARTIFACTS_CHANNELS = {
  'artifacts:state': true,
  'artifacts:write': true,
  'artifacts:retryWriting': true,
  'artifacts:dropWriting': true,
  'artifacts:open': true,
  'artifacts:setPalette': true,
  'artifacts:duplicate': true,
  'artifacts:openInBrowser': true,
  'artifacts:cover': true,
  'artifacts:shot': true,
  'artifacts:trash': true,
  'artifacts:untrash': true,
  'artifacts:erase': true,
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
