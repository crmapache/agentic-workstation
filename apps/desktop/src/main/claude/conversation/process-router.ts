import { callForResult, callFromMessage } from '../calls/call-reasons'
import { announceAgentEdit } from '../changes/agent-edits-tap'
import type { CliMessage } from '../cli/cli-messages'
import { recordField, stringField } from '../cli/cli-messages'
import type { TurnEnd, ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { noteBackground, awaitsBackground } from '../../agents/feed/background-work'
import { linkResumedAgents } from './agent-launches'
import { claudeOf } from './claude-conversation'
import { mergeCommands, modelsFromReply, commandsFromInit, commandsFromChange } from './cli-replies'
import { COMMAND_RESULT_GRACE_MS, BACKGROUND_WAKE_GRACE_MS } from './conversation.constants'
import { forgetTitle } from './session-title'
import { lifecycleOf, isFinalState, isStartupResult } from './turn-command'
import { modelWindowOf, usageFromResult, liveContextTokens, usageFromContextReply } from './usage'
import { gateWake, releaseWake } from './wake-gate'

let modelsAsked = false

/**
 * Начало хода по `system/init`. Он приходит в голове каждого хода; если основного хода
 * не было, его начал сам CLI (досрочно закончился фоновый агент).
 */
const applyInit = (runtime: ConversationRuntime, init: CliMessage) => {
  const { meta } = runtime
  const { host, process } = claudeOf(runtime)
  const sessionId = stringField(init, 'session_id')

  host.onCommands(
    meta.projectPath,
    mergeCommands(host.knownCommands(meta.projectPath), commandsFromInit(init)),
  )
  runtime.update({
    activeModel: stringField(init, 'model') || meta.activeModel,
    sessionId: sessionId || meta.sessionId,
  })

  // Ход начал сам CLI: нашего сообщения за ним нет, отметки прошлого к нему не относятся.
  if (runtime.beginOwnTurn()) claudeOf(runtime).state.turnCommand = null

  // Окно контекста - с первого хода вкладки: итог хода принёс бы его только в конце, и
  // весь первый ход, сколько бы он ни шёл, кольцо стояло бы на нуле. Как в ACC - на
  // каждом init: CLI отвечает на это и посреди хода.
  askContext(runtime)

  if (!modelsAsked && process) {
    modelsAsked = true
    process
      .control({ subtype: 'list_models' })
      .then((reply) => host.onModels(modelsFromReply(reply)))
      .catch(() => {
        modelsAsked = false
      })
  }
}

/**
 * Точные цифры контекста у CLI - занятое и окно. Не ответил - остаются прежние. Ответ процесса,
 * который уже ушёл на перезапуск, - не в счёт: у следующего окно может быть другим (ADR 0267).
 */
const askContext = (runtime: ConversationRuntime) => {
  const { process } = claudeOf(runtime)

  process
    ?.control({ subtype: 'get_context_usage' })
    .then((reply) => {
      if (claudeOf(runtime).process !== process) return

      runtime.update({ usage: usageFromContextReply(reply, runtime.meta.usage) })
    })
    .catch(() => undefined)
}

/** Строки хода, которые после отката к нему уже не относятся к разговору. */
const STRAY_TYPES = new Set(['result', 'assistant', 'stream_event', 'user'])

/** Ход закрыт - по итогу CLI или без него: вкладка свободна, цифры контекста, очередь, сон. */
const closeTurn = (runtime: ConversationRuntime, end: TurnEnd) => {
  const claude = claudeOf(runtime)

  claude.state.settle()
  claude.state.turnCommand = null
  // Файлы хода - по точным правкам и сверкой с диском, пока их никто не тронул. Список
  // уточняется синхронно, до отправки окну: промежуточного окно не видит.
  claude.turnRevert.captureEnd().catch((error: unknown) => {
    console.warn('[claude] файлы хода не сверились:', error)
  })
  // Лента, свободная вкладка, исход - общее для провайдеров. Цифры контекста и расход
  // спрашиваются у процесса до очереди: она может сменить процесс (отложенный перезапуск).
  runtime.settleTurn(end)
  askContext(runtime)
  claude.host.onUsageHint(runtime)
  runtime.afterTurn(!end.interrupted && !end.isError)
}

/**
 * Конец хода: итог в ленту, цифры контекста, заголовок и очередь. Рукопожатие свежего
 * процесса (turn-command.ts) - не конец настоящего хода, который уже идёт: false.
 */
const applyResult = (runtime: ConversationRuntime, result: CliMessage): boolean => {
  const { meta } = runtime
  const { feed, state } = claudeOf(runtime)
  const interrupted = meta.stopRequestedAt !== null

  if (isStartupResult(result, state.freshProcess, interrupted)) {
    state.settle()

    return false
  }

  const isError = result['is_error'] === true

  feed.builder.finishTurn(result, interrupted)

  const stillWorking = awaitsBackground(feed.builder)
  const call = callForResult(result, { interrupted, stillWorking })

  if (call) runtime.host.onCall(meta.id, call)

  state.modelWindow = modelWindowOf(result, meta.activeModel) || state.modelWindow
  closeTurn(runtime, {
    interrupted,
    isError,
    usage: usageFromResult(result, meta.usage, meta.activeModel, state.askedWindow),
  })

  return true
}

/**
 * Отметка CLI о нашем сообщении. Взял в работу - процесс уже не «только поднят»: пустой
 * итог дальше - ответ на сообщение. Команда хода кончилась - её итог приходит раньше
 * отметки; если ход и после паузы всё ещё идёт, итог потерялся, и ход закрывается без
 * него, а не висит «в работе» с вечным Stop.
 */
const applyLifecycle = (runtime: ConversationRuntime, uuid: string, state: string) => {
  // Признаки того процесса, чья это отметка: таймер закрывает только его ход. Процесс сменился за
  // паузу - ход идёт уже у следующего, и отметка прошлого его не касается.
  const owner = claudeOf(runtime).state

  if (!uuid || owner.turnCommand !== uuid) return

  if (state === 'started') owner.settle()

  if (!isFinalState(state)) return

  setTimeout(() => {
    const isOwnersTurn = claudeOf(runtime).state === owner && owner.turnCommand === uuid

    if (runtime.isDisposed || !isOwnersTurn || !runtime.turnActive) return

    console.warn('[claude] команда хода кончилась, а итога нет - ход закрыт без него:', uuid)

    const interrupted = runtime.meta.stopRequestedAt !== null

    claudeOf(runtime).feed.builder.closeTurnWithoutResult(interrupted)
    closeTurn(runtime, { interrupted, isError: false, usage: runtime.meta.usage })
  }, COMMAND_RESULT_GRACE_MS).unref()
}

/**
 * Строка потока CLI - в ленту и в состояние разговора. Ход, который CLI начал сам, становится
 * ходом со следующей строкой, а пустой подъём не становится вовсе (wake-gate.ts).
 */
export const routeMessage = (runtime: ConversationRuntime, message: CliMessage): void => {
  for (const line of gateWake(runtime, message)) routeLine(runtime, line)
}

/** Придержанный init хода, который CLI начал сам, - в разговор сейчас (вопрос, выход процесса). */
export const flushWake = (runtime: ConversationRuntime): void => {
  const init = releaseWake(runtime)

  if (init) routeLine(runtime, init)
}

/**
 * Строка потока, прошедшая придержку. Субагенты (`parent_tool_use_id`) и их init ход не
 * начинают и цифры контекста не трогают.
 */
const routeLine = (runtime: ConversationRuntime, message: CliMessage): void => {
  const { meta } = runtime
  const { feed, host } = claudeOf(runtime)
  const isMain = !message['parent_tool_use_id']

  const isMainInit = message.type === 'system' && message.subtype === 'init' && !message['task_id']

  // Новый основной ход (его мог начать и сам CLI, когда досрочно кончился фоновый
  // агент) - уже не хвост отрезанного: иначе его итог потерялся бы, и разговор навсегда
  // остался бы «в работе».
  if (isMainInit && isMain) claudeOf(runtime).state.discardStray = false

  // Хвост хода, отрезанного откатом: CLI про него молчит, а то, что всё же пришло, - лишнее.
  if (claudeOf(runtime).state.discardStray && STRAY_TYPES.has(message.type)) return

  // Строки панели (прогресс вопроса сбоку, моды) - не события разговора: ленте их не нести.
  if (host.panel?.line(runtime, message)) return

  if (message.type === 'result') {
    // Итог отработан (очередь, перезапуск): следующее слово - продолжение оборванной работы.
    // Рукопожатие свежего процесса ходом не было - панели о нём знать незачем.
    if (applyResult(runtime, message)) host.panel?.afterResult(runtime, message)

    return
  }

  const lifecycle = isMain ? lifecycleOf(message) : null

  if (lifecycle) return applyLifecycle(runtime, lifecycle.uuid, lifecycle.state)

  // Лимит и ошибка ответа зовут человека (звук, свечение вкладки).
  callFromMessage(runtime, message, isMain)

  // Картина лимита поменялась (CLI шлёт это, когда окно подходит к пределу или упёрлось).
  if (message.type === 'rate_limit_event') host.onUsageHint(runtime, message)

  // Лента держит дифф правки обрезанным для показа - точные правки хода копит откат; их же
  // видит локальная история (ADR 0045): «до» правки агента, если её снимок опоздал.
  const edit = claudeOf(runtime).turnRevert.observe(message)

  if (edit) announceAgentEdit(edit)
  feed.builder.apply(message)
  feed.schedule()
  linkResumedAgents(runtime)

  noteBackground(runtime, feed.builder, BACKGROUND_WAKE_GRACE_MS)

  // Вход истёк: процесс держит мёртвый токен в памяти - следующий ход пусть идёт в новом.
  if (message.type === 'assistant' && message['error'] === 'authentication_failed') {
    runtime.restartSession()
  }

  if (isMainInit) {
    applyInit(runtime, message)
  } else if (message.type === 'system' && message.subtype === 'commands_changed') {
    const commands = commandsFromChange(message)

    if (commands) host.onCommands(meta.projectPath, commands)
  } else if (message.type === 'conversation_reset') {
    // /clear: CLI начал новый разговор под новым id - вкладка продолжает уже его, а
    // контекст и цена того разговора к этому отношения не имеют.
    feed.forgetEarlier()
    forgetTitle(runtime)
    runtime.update({
      sessionId: stringField(message, 'new_conversation_id') || meta.sessionId,
      usage: { ...meta.usage, contextTokens: 0 },
    })
  } else if ((message.type === 'assistant' || message.type === 'stream_event') && isMain) {
    claudeOf(runtime).state.settle()
  }

  if (message.type === 'assistant' && isMain) {
    const tokens = liveContextTokens(message)
    const model = stringField(recordField(message, 'message'), 'model')
    const isRealModel = Boolean(model) && !model.startsWith('<')

    if (tokens > 0 || isRealModel) {
      runtime.update({
        usage: tokens > 0 ? { ...meta.usage, contextTokens: tokens } : meta.usage,
        activeModel: isRealModel ? model : meta.activeModel,
      })
    }
  }
}
