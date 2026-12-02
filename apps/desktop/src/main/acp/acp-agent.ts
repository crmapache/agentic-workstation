import type { AccountUsage } from '@shared/account-usage'
import type { CliNeed, ModelInfo, EffortLevel, PermissionMode } from '@shared/conversation'
import type { ProviderId } from '@shared/providers'

import type { Environment } from '../process/shell-env'
import type { AcpFollower, AcpOwnEvent, AcpFollowFrom } from './acp-follow'
import type { AcpLogin } from './acp-sign-in'
import type { AcpToolId, AcpToolLens, AcpPromptReader } from './feed/acp-feed-options'
import type { AcpConfigOption, AcpSessionSetup } from './protocol/acp-types'

/** Найденный CLI агента: путь и окружение оболочки входа человека. */
export type AcpCli = { binary: string; version: string; env: Environment }

/** Как поднять процесс агента: аргументы и переменные сверх окружения человека. */
export type AcpLaunch = { args: string[]; env: Record<string, string> }

/**
 * Агент ACP для ядра (ADR 0092): всё, чем агенты отличаются. Ядро (`main/acp`) ведёт процесс,
 * протокол, ленту и вопросы одинаково, а это описание даёт драйвер агента
 * (`main/antigravity`, `main/kimi`).
 */
export type AcpAgent = {
  provider: ProviderId
  /** Имя в журнале главного процесса. */
  tag: string
  /** CLI агента на этой машине; null - не найден. */
  locate: () => Promise<AcpCli | null>
  /**
   * Чего не хватает, когда locate - null: сам CLI на месте, а нет программы, без которой он не
   * работает (Kimi Code на Windows - Git Bash). null - не нашёлся сам CLI.
   */
  needs?: () => Promise<CliNeed | null>
  /**
   * Аргументы и окружение процесса: своя папка IDE, телеметрия. mode - режим разговора: у
   * `agy` «без вопросов» - флаг запуска, а не режим ACP.
   */
  launch: (mode: PermissionMode) => AcpLaunch
  /** Режимы IDE, которые даёт агент, по порядку меню. */
  modes: readonly PermissionMode[]
  /** Режим ACP (id режима агента) для режима IDE. */
  modeOf: (mode: PermissionMode) => string
  /** Режим IDE по режиму агента (агент сам перешёл, например, из плана). */
  modeFrom: (agentMode: string) => PermissionMode | null
  /** Уровень усилия IDE ↔ значение настройки размышления агента. */
  effortOf: (effort: EffortLevel, option: AcpConfigOption) => string | null
  effortsOf: (option: AcpConfigOption) => EffortLevel[]
  /**
   * Порядок меню моделей - новейшие первыми: меню показывает первые сразу, остальное прячет в
   * свёрнутую группу. Нет - порядок агента (у `agy` модели разных семей, их не сравнить).
   */
  lineup?: (models: readonly ModelInfo[]) => ModelInfo[]
  /** Своё агента о вызовах: имя инструмента, коннектор, вопрос, артефакт. */
  lens: (servers: readonly string[]) => AcpToolLens
  /** Устойчивая часть id вызова (у Kimi номер до двоеточия меняется при повторе). */
  toolId: AcpToolId
  /**
   * Что агент при повторе истории отдаёт сообщением человека, хотя писал не человек (Kimi: отчёты
   * фоновых задач, загруженный скилл, ход цели). Нет - всё повторённое считается словами человека.
   */
  prompts?: AcpPromptReader
  /**
   * Ходы, которые агент начинает сам и по ACP не присылает, и его фоновые задачи (ADR 0137, Kimi
   * 2.7: отчёт фоновой задачи, ход цели, сообщение из его очереди) - драйвер читает их из журнала
   * агента. Нет - всё, что делает агент, приходит по ACP.
   */
  follow?: (
    sessionId: string,
    from: AcpFollowFrom,
    emit: (event: AcpOwnEvent) => void,
  ) => AcpFollower
  /**
   * Когда написаны сообщения разговора (ACP повторяет историю без времени): ответ - время куска
   * сообщения человека по его тексту, null - не известно. Нет - время повтора.
   */
  historyTimes?: (sessionId: string) => Promise<(text: string) => number | null>
  /** Указания IDE панели (acp-briefing.ts): где агент работает и как человек ему отвечает. */
  briefing: string
  /**
   * Указания IDE полями `session/new` и `resume` (`agy`: `_meta.antigravity.systemPrompt.append`
   * - только дописать, ADR 0094). null - так агент не умеет: панель отдаёт их `prepare`, прогон -
   * первым сообщением. Заметка о редакторе идёт в сообщении, здесь - постоянное.
   */
  instructions: ((text: string) => Record<string, unknown>) | null
  /**
   * Подготовить свою папку агента до первого процесса: указания, которые агент берёт только с
   * диска (Kimi: профиль агента, `acp` не принимает ни `--agent-file`, ни поля сессии).
   */
  prepare?: () => Promise<void>
  /** Вход силами CLI агента: аргументы, окружение, ждёт ли он код со страницы входа. */
  login: () => AcpLogin
  /** Что агент сказал о входе в ответе сессии (`_meta`): тариф и где его поднять. */
  planOf?: (setup: AcpSessionSetup) => { plan: string; upgradeUrl: string } | null
  /**
   * Стереть с диска то, что агент оставляет о сессии после `session/delete` или без него (ADR
   * 0155): `agy` удалять не умеет - его файлы в своей папке IDE; Kimi удаляет папку сессии, а
   * строка индекса с её папкой и проектом остаётся. Зовётся и для пробных сессий каталога и
   * прогонов. Не вышло - бросает.
   */
  forget?: (sessionId: string) => Promise<void>
  /** Новый разговор родился в папке: агенту, который сам её нигде не пишет (`agy`). */
  notePlace?: (sessionId: string, cwd: string) => Promise<void>
  /**
   * Сбой хода, который агент не говорит по ACP: ответ - обычный `end_turn`, а причина - только в
   * его журнале (Kimi 2.7: кончился лимит подписки). since - когда ход отправлен (мс). Ответ -
   * слова сбоя; null - ход кончился сам. Нет - агент говорит о сбоях ответом на `session/prompt`.
   */
  turnFailure?: (sessionId: string, since: number) => Promise<string | null>
  /**
   * Лимиты подписки (кольца под полем): по ACP их нет, драйвер спрашивает сервер агента сам. null
   * - сейчас не узнать (токен истёк, сервер не ответил). Нет - агент лимитов не показывает.
   */
  usage?: () => Promise<AccountUsage | null>
  /**
   * Имя разговора от агента, который по ACP вместо имени шлёт начало сообщения (Kimi 2.7:
   * `session_info_update` - первые 200 знаков, а имя от модели Kimi даёт только своему окну).
   * prompts - слова человека по порядку. Есть - присланное по ACP имя вкладка не берёт. null -
   * назвать не вышло, спросим на следующем сообщении.
   */
  title?: (prompts: readonly string[]) => Promise<string | null>
}
