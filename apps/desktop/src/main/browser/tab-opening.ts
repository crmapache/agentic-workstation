import { isAgentGroup, AGENT_GROUP_TITLE } from '@agentic-workstation/browser-protocol/protocol'
import type { BrowserMethods } from '@agentic-workstation/browser-protocol/protocol'

import type { HubPort } from './browser-hub'
import type { BrowserSessions } from './browser-sessions'

/**
 * Новые вкладки в общей группе профиля (ADR 0273). Группу ищет и заводит расширение; прежняя его
 * сборка этого не умеет - ей IDE называет id, а не знает его - находит группу по имени (её могла
 * завести и другая IDE). Открытия в профиле идут по одному: прежнее расширение на два разом завело бы
 * две группы.
 */
export class TabOpening {
  private readonly lines = new Map<string, Promise<unknown>>()

  constructor(
    private readonly hub: HubPort,
    private readonly sessions: BrowserSessions,
  ) {}

  open(
    profileKey: string,
    url: string,
    keep: boolean,
  ): Promise<BrowserMethods['tabs.open']['result']> {
    const turn = (this.lines.get(profileKey) ?? Promise.resolve()).then(async () => {
      const groupId = this.sessions.groupIn(profileKey) ?? (await this.findGroup(profileKey))
      const opened = await this.hub.request(profileKey, 'tabs.open', {
        url,
        groupId,
        groupTitle: AGENT_GROUP_TITLE,
        ...(keep && { keep }),
      })

      this.sessions.groupSeen(profileKey, opened.groupId)

      return opened
    })
    const settled = turn.catch(() => undefined)

    this.lines.set(profileKey, settled)
    void settled.then(() => {
      if (this.lines.get(profileKey) === settled) this.lines.delete(profileKey)
    })

    return turn
  }

  private async findGroup(profileKey: string): Promise<number | null> {
    const { groups } = await this.hub.request(profileKey, 'tabs.list', {})

    return groups.find(isAgentGroup)?.groupId ?? null
  }
}
