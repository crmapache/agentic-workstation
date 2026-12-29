import { parseGateway } from './guest-request'
import type { AgentRequest } from './guest-request'

/** Как поднять агента ACP (Kimi Code, Antigravity) для гостя. Приходит с чужого компьютера. */
export type AcpRequest = {
  /** Папка проекта гостя; пусто - процесс-каталог: модели и прошлые разговоры. */
  guestDir: string
  /** Указания IDE гостя и его харнес - к промпту агента. */
  briefing: string
  gateway: AgentRequest['gateway']
}

const BRIEFING_MAX = 400_000

export const parseAcpRequest = (value: Record<string, unknown>): AcpRequest => {
  const { guestDir, briefing } = value

  return {
    guestDir: typeof guestDir === 'string' ? guestDir.slice(0, 4096) : '',
    briefing: typeof briefing === 'string' ? briefing.slice(0, BRIEFING_MAX) : '',
    gateway: parseGateway(value['gateway']),
  }
}
