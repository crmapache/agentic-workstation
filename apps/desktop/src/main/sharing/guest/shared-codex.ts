import type { LineTransport } from '../../process/line-transport'
import type { CodexCli } from '../../codex/cli/codex-locator'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import { ChannelLines } from './channel-lines'
import { startCodexHands } from './codex-hands'
import { CodexLines, CodexJournals } from './codex-lines'
import type { JournalBook } from './journal-book'
import type { OpenAgent } from './journal-courier'
import { SharedAwayError } from './shared-away'

export type CodexPlace = {
  cli: CodexCli
  projectPath: string
  connectors: GatewayLaunch | null
  /** Поток, который продолжается или ветвится; новый разговор - null. */
  threadId: string | null
}

export type SharedCodexInput = {
  /** Просьба к хозяину поднять агента; не на связи - null. */
  openAgent: OpenAgent
  /**
   * Где агенту работать: Codex этого компьютера (из него только исполнитель команд, вход ему не
   * нужен), папка проекта и коннекторы разговора - шлюз свой, до него агент дойдёт туннелем.
   * null - процесс без рук: модели, лимиты, история.
   */
  place: CodexPlace | null
  key: string
  book: JournalBook
}

const portOf = (connectors: GatewayLaunch | null): number | null => {
  const url = connectors?.servers[0]?.url

  return url ? Number(new URL(url).port) : null
}

/**
 * Codex на общем аккаунте (ADR 0309): процесс - у хозяина, исполнитель команд и коннекторы - здесь.
 * Исполнитель живёт столько же, сколько канал к агенту.
 */
export const openSharedCodex = async (input: SharedCodexInput): Promise<LineTransport> => {
  const { place } = input
  const connectors = place?.connectors ?? null
  const journals = place && new CodexJournals({ ...input, ...place, env: place.cli.env })
  const journal = (await journals?.bring()) ?? null
  const hands = place && (await startCodexHands(place.cli, place.projectPath))
  const gateway = portOf(connectors)
  const channel = input.openAgent(
    {
      ...(hands && { handsToken: hands.token }),
      ...(journal && { journal }),
      ...(connectors &&
        gateway !== null && {
          gateway: {
            token: connectors.token,
            servers: connectors.servers.map((server) => server.name),
            allowed: connectors.allowed,
          },
        }),
    },
    { ...(hands && { hands: hands.port }), ...(gateway !== null && { gateway }) },
  )

  if (!channel) {
    await hands?.stop()
    throw new SharedAwayError()
  }

  channel.whenClosed(() => void hands?.stop())

  const lines = new ChannelLines(channel)

  return journals ? new CodexLines(lines, journals) : lines
}
