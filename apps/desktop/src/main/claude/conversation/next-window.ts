import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { claudeOf } from './claude-conversation'

/**
 * Процесса у разговора сейчас нет, а выбранное в Settings окно - не то, на котором он работал
 * (ADR 0267): счётчик под полем сразу показывает окно, с которым процесс поднимется, а не ждёт
 * следующего сообщения. Точное скажет сам CLI на первом init. «Как решит Claude Code» заранее не
 * узнать - остаётся прежнее.
 */
export const showNextWindow = (runtime: ConversationRuntime): void => {
  const claude = claudeOf(runtime)
  const window = claude.host.contextWindow()
  const { usage } = runtime.meta

  if (claude.process || window === null || usage.contextWindow === 0) return

  const contextWindow = Math.min(window, claude.state.modelWindow || window)

  if (contextWindow !== usage.contextWindow) runtime.update({ usage: { ...usage, contextWindow } })
}

/**
 * Процесс вышел. Окно сменили, пока он работал, - счётчик переходит на новое; не меняли (сон) -
 * последняя цифра CLI вернее нашей: переменная в настройках репозитория перебивает флаг.
 */
export const showWindowAfterExit = (runtime: ConversationRuntime): void => {
  const { host, state } = claudeOf(runtime)

  if (state.askedWindow !== host.contextWindow()) showNextWindow(runtime)
}
