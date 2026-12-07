import type { Conversation } from '@shared/conversation'

import type { ConversationRuntime } from '../conversation/conversation-runtime'
import type { PanelDriver } from './agent-panel'
import type { TabStrip } from './tab-strip'

/**
 * Что ушло вместе с удалённым разговором: его сессия и вкладки - открытые (сам и нерождённые
 * форки) и закрытые.
 */
export type ConversationErased = {
  projectPath: string
  /** id сессии у провайдера; пусто - разговор не начинался, у провайдера его не было. */
  sessionId: string
  conversationIds: string[]
}

/** Что удалению нужно от панели: её разговоры, полоса вкладок и драйвер провайдера. */
export type EraseHost = {
  runtimes: ReadonlyMap<string, ConversationRuntime>
  tabs: Pick<TabStrip, 'drop' | 'stored' | 'forgetClosed'>
  driver: Pick<PanelDriver, 'hasJournal' | 'deleteSession' | 'forgetConversation'>
  /** Вкладка ушла насовсем: забыть, что о ней помнит сама панель (запасные вкладки). */
  forget: (conversationId: string) => void
}

/** То из списка, для чего проверка сказала «да»; проверки идут разом, порядок списка - как был. */
const filterAsync = async <T>(
  items: readonly T[],
  fits: (item: T) => Promise<boolean>,
): Promise<T[]> => {
  const verdicts = await Promise.all(items.map(fits))

  return items.filter((_item, index) => verdicts[index] === true)
}

const runtimeOf = (host: EraseHost, conversationId: string): ConversationRuntime => {
  const runtime = host.runtimes.get(conversationId)

  if (!runtime) throw new Error(`Разговора ${conversationId} нет`)

  return runtime
}

/**
 * Что стереть: сессию разговора в проекте. conversationId - вкладка, на которой он открыт (null -
 * не открыт: удаление из истории); closedId - закрытая вкладка, которую назвали прямо (у пустой
 * сессии нет, её узнать иначе нечем).
 */
export type EraseTarget = {
  projectPath: string
  sessionId: string
  conversationId: string | null
  closedId?: string | null | undefined
}

/** Вкладка, на которой открыт разговор этой сессии проекта; null - не открыт. */
export const openTabOf = (
  runtimes: ReadonlyMap<string, ConversationRuntime>,
  projectPath: string,
  sessionId: string,
): string | null =>
  [...runtimes.values()].find(
    ({ meta }) =>
      sessionId !== '' && meta.projectPath === projectPath && meta.sessionId === sessionId,
  )?.meta.id ?? null

/**
 * Стереть разговор насовсем (ADR 0155): его вкладка уходит мимо «Recently closed» (и
 * закреплённая), процесс гаснет, провайдер стирает сессию с диска. С ним уходят его закрытые
 * копии (тот же разговор, вкладку которого закрыли раньше) и нерождённые форки, открытые и
 * закрытые: своего журнала у них нет, их лента - этот разговор. Родившийся форк - свой разговор
 * со своим журналом, он остаётся. Ответ - что ушло (и закрытые вкладки: окно забудет их
 * черновики) и стёр ли провайдер всё.
 */
export const eraseChat = async (
  host: EraseHost,
  target: EraseTarget,
): Promise<{ erased: ConversationErased; complete: boolean }> => {
  const { projectPath, sessionId, conversationId } = target

  if (conversationId) runtimeOf(host, conversationId)

  const isUnborn = async (tab: Pick<Conversation, 'projectPath' | 'sessionId' | 'fork'>) =>
    sessionId !== '' &&
    tab.projectPath === projectPath &&
    tab.fork?.sourceSessionId === sessionId &&
    !(await host.driver.hasJournal(projectPath, tab.sessionId))
  const open = [...host.runtimes.values()].map((runtime) => runtime.meta)
  const forks = await filterAsync(open, async (meta) =>
    meta.id === conversationId ? false : isUnborn(meta),
  )
  const closedForks = new Set(
    (await filterAsync(host.tabs.stored(), ({ stored }) => isUnborn(stored))).map(
      ({ stored }) => stored.id,
    ),
  )

  // Пока шли проверки, вкладку могли закрыть или удалить: сам разговор - снова по id (нет -
  // ошибка), форки - только те, что ещё стоят.
  if (conversationId) runtimeOf(host, conversationId)

  const ids = [
    ...(conversationId ? [conversationId] : []),
    ...forks.map((meta) => meta.id).filter((id) => host.runtimes.has(id)),
  ]
  const runtimes = ids.map((id) => host.tabs.drop(id))
  const closed = host.tabs.forgetClosed(
    (stored) =>
      ids.includes(stored.id) ||
      stored.id === target.closedId ||
      closedForks.has(stored.id) ||
      (sessionId !== '' && stored.projectPath === projectPath && stored.sessionId === sessionId),
  )

  for (const id of ids) {
    host.forget(id)
    host.driver.forgetConversation?.(id)
  }

  // Упрямый процесс не держит удаление: сессию стираем и после сбоя остановки.
  await Promise.all(
    runtimes.map((runtime) =>
      runtime
        .dispose()
        .catch((error: unknown) => console.warn('[agents] разговор не погас:', error)),
    ),
  )

  const complete =
    sessionId === '' ||
    (await host.driver.deleteSession(projectPath, sessionId).catch((error: unknown) => {
      console.warn('[agents] сессия не стёрлась:', sessionId, error)

      return false
    }))
  const conversationIds = [...new Set([...ids, ...closed])]

  return { erased: { projectPath, sessionId, conversationIds }, complete }
}

/** Стереть разговор открытой вкладки (eraseChat): его сессию и всё, что ушло с ней. */
export const eraseConversation = async (
  host: EraseHost,
  conversationId: string,
): Promise<{ erased: ConversationErased; complete: boolean }> => {
  const { projectPath, sessionId } = runtimeOf(host, conversationId).meta

  return eraseChat(host, { projectPath, sessionId, conversationId })
}
