import type { GuestHarness } from '../harness/guest-harness'
import { harnessBriefing } from '../harness/guest-harness'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import { AcpLines } from './acp-lines'
import { ChannelLines } from './channel-lines'
import type { OpenAgent } from './journal-courier'
import { SharedAwayError } from './shared-away'

export type AcpPlace = {
  projectPath: string
  /** Разговор; null - процесс-каталог: модели и прошлые разговоры проекта. */
  chat: {
    /** Шлюз этого разговора: руки и коннекторы гостя. */
    connectors: GatewayLaunch
    harness: GuestHarness
    /** Указания IDE гостя: где агент работает, пояс человека. */
    briefing: string
  } | null
}

/**
 * Kimi Code или Antigravity на чужом аккаунте (ADR 0309): процесс у хозяина, руки, коннекторы и харнес -
 * здесь.
 */
export const openSharedAcp = (openAgent: OpenAgent, { projectPath, chat }: AcpPlace): AcpLines => {
  const url = chat?.connectors.servers[0]?.url
  const channel = openAgent(
    {
      guestDir: projectPath,
      ...(chat && {
        briefing: [
          chat.briefing,
          `The project of the user is the folder ${projectPath} on their computer (${process.platform}). Work with its files and run commands only with the tools of the "hands" server.`,
          harnessBriefing(chat.harness),
        ]
          .filter(Boolean)
          .join('\n\n'),
        gateway: {
          token: chat.connectors.token,
          servers: chat.connectors.servers.map((server) => server.name),
          allowed: [],
        },
      }),
    },
    { ...(url && { gateway: Number(new URL(url).port) }) },
  )

  if (!channel) throw new SharedAwayError()

  return new AcpLines(new ChannelLines(channel))
}
