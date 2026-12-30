import type { Command } from '@agentic-workstation/remote-protocol/commands'

import type { LivePort, BridgePorts } from './bridge-ports'
import type { Outcome } from './command-ledger'
import type { Redact } from './fit'
import { done, fail } from './outcomes'
import { ownedConversations } from './panels'
import type { ProjectKeys } from './project-keys'

export type RecordingCommand = Extract<Command, { name: `recordings.${string}` }>

/**
 * Знак записей разговора: появилась, удалена или файл пропал - знак другой, и телефон их перечитает.
 * Записей нет - undefined.
 */
export const recordingsPrint = (
  recordings: LivePort['recordings'] | undefined,
  conversationId: string,
  sessionId: string,
): string | undefined => {
  const known = recordings?.ofChat(conversationId, sessionId) ?? []
  const kept = known.filter(({ isAvailable }) => isAvailable).length

  return known.length ? `${known.length}.${kept}.${known.at(-1)?.id ?? ''}` : undefined
}

/** Записей в ответе: старше в ленте телефона и не видно - она отдаётся страницами. */
const LISTED = 60

/**
 * Записи работы ИИ телефону (ADR 0311): список разговора и чтение файла кусками. Только проектов,
 * открытых в IDE; удалить запись с телефона нельзя.
 */
export class RecordingCommands {
  constructor(
    private readonly ports: BridgePorts,
    private readonly keys: () => ProjectKeys,
    private readonly redact: () => Redact,
  ) {}

  async run(command: RecordingCommand): Promise<Outcome> {
    const recordings = this.ports.live?.recordings

    if (!recordings) return fail('refused', 'notSupported')

    if (command.name === 'recordings.list') {
      const { conversationId } = command.args
      const conversation = ownedConversations(this.ports.panels).find(
        (one) => one.conversation.id === conversationId,
      )?.conversation

      if (!conversation || !this.keys().isOpen(conversation.projectPath)) return fail('notFound')

      const redact = this.redact()

      return done({
        recordings: recordings
          .ofChat(conversationId, conversation.sessionId)
          .slice(-LISTED)
          .map(({ id, anchor, title, host, durationMs, poster, isAvailable }) => ({
            id,
            anchor,
            title: redact(title),
            host,
            durationMs,
            poster,
            isAvailable,
          })),
      })
    }

    const projectPath = recordings.projectOf(command.args.id)

    // Записи закрытого проекта телефон не называла IDE: их нет.
    if (projectPath !== null && !this.keys().isOpen(projectPath)) return fail('notFound')
    if (command.name === 'recordings.map')
      return done({ map: await recordings.map(command.args.id) })

    const { id, from, to } = command.args
    const bytes = await recordings.read(id, from, to)

    return done({ data: bytes && Buffer.from(bytes).toString('base64') })
  }
}
