import type {
  TabOwner,
  HostChannel,
  BrowserMethods,
  RequestMessage,
} from '@agentic-workstation/browser-protocol/protocol'

import { cursorPathOf, cursorDurationOf } from '../common/cursor-path'
import type { AgentTabs } from './agent-state'
import { pruneAxTree } from './ax-prune'
import type { Debuggers } from './debugger'
import type { HostLink } from './host-link'
import { MethodError } from './method-error'
import type { OverlayControl } from './overlay-control'
import { getTab, listTabs } from './tabs'

export type MethodDeps = {
  debuggers: Debuggers
  overlay: OverlayControl
  agentTabs: AgentTabs
  /** Новая вкладка агента - и проверка, что её соседи не покажут скрытую (HiddenTabsGuard). */
  openTab: AgentTabs['open']
  /** Сессии IDE поменялись - окно значка покажет их. */
  sessionsChanged: () => void
  /** IDE назвала профиль Chrome этой копии позже welcome (ADR 0052). */
  chromeProfile: (name: string) => Promise<void>
}

const tabIdOf = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new MethodError('bad-request', 'tabId must be a tab id.')
  }

  return value
}

/** Фрейм другого процесса для команды: id фрейма строкой или ничего (сама вкладка). */
const frameOf = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined

  if (typeof value !== 'string' || !value) {
    throw new MethodError('bad-request', 'frame must be a frame id.')
  }

  return value
}

const tabIdsOf = (value: unknown): number[] => {
  if (!Array.isArray(value)) throw new MethodError('bad-request', 'tabIds must be a list.')

  return value.map(tabIdOf)
}

/** Кто оставил вкладку человеку; null - агент снова в ней работает. */
const ownerOf = (value: unknown): TabOwner | null => {
  if (value === null || value === undefined) return null

  const { id, title } = value as Partial<TabOwner>

  if (typeof id !== 'string' || !id) {
    throw new MethodError('bad-request', 'owner must name a conversation.')
  }

  return { id, title: String(title ?? '').slice(0, 80) }
}

/**
 * Методы, которые зовёт IDE (browser-protocol: BrowserMethods). Отладчик вкладки помнит все
 * IDE, которые его подключили (dev и установленная могут держать одну вкладку): отключается
 * он, только когда отпустила последняя, - иначе одна IDE ломала бы работу другой. Ушла IDE -
 * её вкладки отпускаются, чужие остаются.
 */
export const createMethods = (deps: MethodDeps) => {
  const owners = new Map<number, Set<HostChannel>>()

  /** Отпустить отладчик вкладки от IDE channel; последняя IDE - отключить его совсем. */
  const detachFrom = async (tabId: number, channel: HostChannel): Promise<null> => {
    const channels = owners.get(tabId)

    channels?.delete(channel)

    if (channels?.size) return null

    owners.delete(tabId)

    return deps.debuggers.detach(tabId)
  }

  /** Вкладки и группы профиля с тем, что IDE не увидит сама: общая группа и оставленные вкладки. */
  const listing = async (channel: HostChannel): Promise<BrowserMethods['tabs.list']['result']> => {
    const [{ tabs, ...rest }, marks] = await Promise.all([
      listTabs(),
      deps.agentTabs.marks(channel),
    ])

    return {
      ...rest,
      tabs: tabs.map((tab) => {
        const left = marks.ownerOf(tab.tabId)

        return left ? { ...tab, left } : tab
      }),
      agentGroupId: marks.agentGroupId,
    }
  }

  const cdp = async (
    tabId: number,
    method: string,
    params: Record<string, unknown>,
    frame: string | undefined,
  ) => {
    const result = await deps.debuggers.send(tabId, method, params, frame)

    // Полное дерево длинной страницы - десятки мегабайт: IDE получает прореженное (ax-prune).
    if (method === 'Accessibility.getFullAXTree') {
      return pruneAxTree((result as { nodes?: unknown[] } | null)?.nodes ?? [])
    }

    return result
  }

  const handle = async (request: RequestMessage, link: HostLink): Promise<unknown> => {
    const { channel } = link

    switch (request.method) {
      case 'tabs.list':
        return listing(channel)
      case 'tabs.get':
        return getTab(tabIdOf(request.params.tabId))
      case 'tabs.open':
        // groupId и groupTitle - для прежних сборок: группа здесь одна, и её находит AgentGroup.
        return deps.openTab(channel, {
          url: String(request.params.url ?? ''),
          hidden: request.params.keep === true,
        })
      case 'tabs.close':
        await deps.agentTabs.close(tabIdsOf(request.params.tabIds))

        return null
      case 'tabs.leave':
        await deps.agentTabs.leave(
          channel,
          tabIdOf(request.params.tabId),
          ownerOf(request.params.owner),
        )

        return null
      case 'tabs.ungroup':
        // Прежняя IDE так выводит из группы чужие вкладки, а в общей это вкладки соседних агентов.
        return null
      case 'debugger.attach': {
        const tabId = tabIdOf(request.params.tabId)

        await deps.debuggers.attach(tabId)
        owners.set(tabId, (owners.get(tabId) ?? new Set()).add(channel))

        return null
      }
      case 'debugger.detach':
        return detachFrom(tabIdOf(request.params.tabId), channel)
      case 'debugger.frames':
        return deps.debuggers.frames(tabIdOf(request.params.tabId))
      case 'cdp':
        return cdp(
          tabIdOf(request.params.tabId),
          String(request.params.method),
          request.params.params ?? {},
          frameOf(request.params.frame),
        )
      case 'overlay.frame':
        return deps.overlay.frame(
          tabIdOf(request.params.tabId),
          request.params.on === true,
          channel,
        )
      case 'overlay.cursor':
        return deps.overlay.cursor(
          tabIdOf(request.params.tabId),
          Number(request.params.x),
          Number(request.params.y),
          request.params.action,
          {
            path: cursorPathOf(request.params.path),
            duration: cursorDurationOf(request.params.duration),
          },
        )
      case 'sessions.set':
        link.sessions = Array.isArray(request.params.sessions) ? request.params.sessions : []
        deps.sessionsChanged()
        await deps.agentTabs.sessions(channel, link.sessions)

        return null
      case 'profile.chrome':
        await deps.chromeProfile(String(request.params.name))

        return null
      default:
        throw new MethodError('bad-request', 'Unknown method.')
    }
  }

  /**
   * IDE ушла (вышла, упала, host закрылся): отладчики, которые держала только она, отключить,
   * рамки - снять. Её вкладки агента ждут её возвращения (AgentTabs).
   */
  const release = async (channel: HostChannel, keep: ReadonlySet<number> = new Set()) => {
    for (const [tabId, channels] of [...owners]) {
      if (channels.has(channel) && !keep.has(tabId)) await detachFrom(tabId, channel)
    }

    await deps.overlay.release(channel, keep)
  }

  /** Отладчик с вкладки снят без IDE (закрыли вкладку, «Отмена» в плашке Chrome). */
  const forget = (tabId: number) => owners.delete(tabId)

  return { handle, release, forget }
}
