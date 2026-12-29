import { join } from 'node:path'

import { parseAcpRequest } from '../acp-request'
import type { HostAgentStart } from '../host-desk'
import type { AcpCli } from '../../acp/acp-agent'
import { AcpMeter } from './acp-meter'
import type { AcpProviderId } from './acp-recipe'
import { acpRecipe } from './acp-recipe'
import { HostProcess } from './host-process'
import { HostRefusal } from './host-refusal'
import { mouthTo } from './tunnel-mouth'

export type AcpHostPlace = {
  provider: AcpProviderId
  root: string
  /** CLI агента и его папка у IDE хозяина; нет - null. */
  account: () => Promise<{ cli: AcpCli; home: string } | null>
}

/** Поднять Kimi Code или Antigravity для гостя: туннель к его шлюзу, чистая папка, процесс за забором. */
export const startAcpAgent = async (place: AcpHostPlace, start: HostAgentStart): Promise<void> => {
  const { key, channel, spend, refusal } = start
  const request = parseAcpRequest(start.request)
  const account = await place.account()

  if (!account) throw new HostRefusal('This agent is not available on the other computer.')

  const gateway = request.gateway ? await mouthTo(start, 'gateway') : null
  const recipe = await acpRecipe({
    provider: place.provider,
    cli: account.cli,
    ownHome: account.home,
    root: join(place.root, key.id),
    request,
    gateway: {
      entries: (gateway && request.gateway ? request.gateway.servers : []).map((name) => ({
        name,
        url: `http://127.0.0.1:${gateway?.port ?? 0}/mcp/${name}`,
      })),
      token: request.gateway?.token ?? '',
      ports: gateway ? [gateway.port] : [],
    },
  })

  // Пока профиль готовился, ключ могли отозвать: процесс без канала гасить было бы некому.
  if (!channel.isOpen) return

  const meter = new AcpMeter()

  new HostProcess(channel, recipe, {
    onAgent: (message) => {
      const spent = meter.read(message)

      if (spent) spend(spent)
    },
    onGuest: (message) => meter.asked(message),
    refusal,
  })
}
