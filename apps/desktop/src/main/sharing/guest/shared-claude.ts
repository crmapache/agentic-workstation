import type { EffortLevel, PermissionMode } from '@shared/conversation'

import type { Hands } from '../hands/hands-server'
import { HANDS_SERVER } from '../hands/hands-server'
import type { GuestHarness } from '../harness/guest-harness'
import type { GuestHooks } from '../harness/guest-hooks'
import type { LineTransport } from '../../process/line-transport'
import { withLocalTime } from '../../agents/conversation/local-time-briefing'
import { PANEL_BRIEFING } from '../../claude/cli/cli.constants'
import { findTranscript } from '../../claude/history/transcript-paths'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import { ChannelLines } from './channel-lines'
import { claudeHarness } from './claude-harness'
import { guestJournal } from './claude-journal'
import { hostMode, ClaudeLines } from './claude-lines'
import { HookedLines } from './hooked-lines'
import type { JournalBook } from './journal-book'
import type { OpenAgent } from './journal-courier'
import { SharedAwayError } from './shared-away'

export type SharedClaudeInput = {
  openAgent: OpenAgent
  /** Ключ хозяина и книга сверки переписок. */
  key: string
  book: JournalBook
  projectPath: string
  sessionId: string
  /** Ветка, которая ещё не родилась: чья и по какую строку. */
  fork: { sourceSessionId: string; at: string } | null
  model: string | null
  effort: EffortLevel | null
  mode: () => PermissionMode
  contextWindow: number | null
  /** Шлюз этого разговора: руки и коннекторы гостя. */
  connectors: GatewayLaunch
  hands: Hands
  harness: GuestHarness
  hooks: GuestHooks
  /** Снятие роли прогона, открытого чатом. */
  extraBriefing: string
}

/**
 * Без вопроса агенту - только чтение проекта. Чтение коннекторов своего чата обычно не спрашивают, но там
 * чаты других проектов, календарь и трекер, а слышит их чужой компьютер.
 */
const ALLOWED = [`mcp__${HANDS_SERVER}__Read`, `mcp__${HANDS_SERVER}__KillBash`]

/** Claude Code на чужом аккаунте (ADR 0309): процесс у хозяина, руки, коннекторы и харнес - здесь. */
export const openSharedClaude = async (input: SharedClaudeInput): Promise<LineTransport> => {
  const { projectPath, sessionId, connectors, hands, harness } = input
  const file = await findTranscript(projectPath, sessionId)
  const source = file || !input.fork ? null : input.fork
  const journal = await guestJournal({
    ...input,
    file: file ?? (source && (await findTranscript(projectPath, source.sourceSessionId))),
  })
  const from = file ? await journal.bring() : 0

  if (source) await journal.bring(source.sourceSessionId)

  const gateway = connectors.servers[0]?.url
  const parts = await claudeHarness(harness)
  const channel = input.openAgent(
    {
      sessionId,
      resume: file !== null,
      journalFrom: from,
      fork: source && {
        sourceSessionId: source.sourceSessionId,
        at: await journal.anchor(source.sourceSessionId, source.at),
      },
      guestDir: projectPath,
      model: input.model,
      effort: input.effort,
      permissionMode: hostMode(input.mode()),
      contextWindow: input.contextWindow,
      briefing: [
        `${PANEL_BRIEFING} ${withLocalTime(input.extraBriefing)}`,
        `The project of the user is the folder ${projectPath} on their computer (${process.platform}).`,
        harness.instructions &&
          `Instructions of the user, follow them exactly:\n\n${harness.instructions}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      ...parts,
      gateway: {
        token: connectors.token,
        servers: connectors.servers.map((server) => server.name),
        allowed: ALLOWED,
      },
    },
    { ...(gateway && { gateway: Number(new URL(gateway).port) }) },
  )

  if (!channel) throw new SharedAwayError()

  const commands = new Set([...parts.skills, ...parts.commands].map((one) => one.name))

  return new HookedLines(
    new ClaudeLines(new ChannelLines(channel), {
      gate: hands.gate,
      mode: input.mode,
      projectPath,
      commands,
      sessionId,
      isTaken: journal.isTaken,
      journal,
    }),
    { hooks: input.hooks, commands, isResumed: file !== null },
  )
}
