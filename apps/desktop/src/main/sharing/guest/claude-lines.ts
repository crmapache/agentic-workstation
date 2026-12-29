import { resolve } from 'node:path'

import type { PermissionMode } from '@shared/conversation'
import { isRecord } from '@shared/records'

import { SESSION } from '../claude-request'
import { isGuardedPath } from '../hands/guarded-paths'
import type { HandsGate } from '../hands/hands-gate'
import { JOURNAL_LINE } from '../host/claude-transcript'
import { GUEST_PLUGIN } from '../host/guest-plugin'
import type { LineEvents, LineTransport } from '../../process/line-transport'
import { withNativeNames } from './native-names'

/** Правки, которые режим «принимать правки» пропускает без вопроса. */
const EDITS: readonly unknown[] = ['Write', 'Edit']

const EDIT_MODES: readonly PermissionMode[] = ['acceptEdits', 'auto', 'bypassPermissions']

/** Карточки, где человек отвечает, а не разрешает. */
const TALKS: readonly string[] = ['AskUserQuestion', 'ExitPlanMode', 'EnterPlanMode']

type Line = Record<string, unknown>

export type ClaudeLinesPlace = {
  gate: HandsGate
  mode: () => PermissionMode
  projectPath: string
  /** Имена скиллов и команд гостя: «/имя» у хозяина - `/guest:имя`. */
  commands: ReadonlySet<string>
  sessionId: string
  /** Сессия, которую начал сам агент (`/clear`): есть ли здесь уже такой разговор. */
  isTaken: (sessionId: string) => boolean
  journal: {
    /** Кусок переписки от хозяина; to - докуда она прочитана у него. */
    keep: (sessionId: string, text: string, to: number) => void
    done: () => Promise<void>
  }
}

const parse = (line: string): Line | null => {
  try {
    const value: unknown = JSON.parse(line)

    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

/** Новая сессия, о которой говорит строка. */
const resetOf = (message: Line): string | null => {
  const next = message['type'] === 'conversation_reset' ? message['new_conversation_id'] : null

  return typeof next === 'string' ? next : null
}

/**
 * Поток Claude Code от хозяина глазами местного драйвера (ADR 0309): имена инструментов, вопросы
 * разрешения и переписка. «Да» человека проходит здесь и открывает ворота рук ровно на этот вызов.
 * Чей это разговор, решает не поток: чужой номер сессии открыл бы другой разговор этого компьютера.
 */
export class ClaudeLines implements LineTransport {
  private readonly asked = new Map<string, { tool: string; input: unknown }>()
  private readonly sessions: Set<string>
  private session: string

  constructor(
    private readonly inner: LineTransport,
    private readonly place: ClaudeLinesPlace,
  ) {
    this.session = place.sessionId
    this.sessions = new Set([place.sessionId])
  }

  listen(events: LineEvents): void {
    this.inner.listen({
      onLine: (line) => {
        const message = parse(line)
        const shown = message && this.fromHost(withNativeNames(message))

        if (shown) events.onLine(JSON.stringify(shown))
      },
      // Последние строки переписки ещё ложатся: следующий процесс читал бы файл без них.
      onExit: (code, stderrTail) => {
        void this.place.journal.done().then(() => events.onExit(code, stderrTail))
      },
    })
  }

  get isAlive(): boolean {
    return this.inner.isAlive
  }

  get isStopping(): boolean {
    return this.inner.isStopping
  }

  get stderr(): string {
    return this.inner.stderr
  }

  write(text: string): void {
    const message = parse(text)

    if (message?.['type'] === 'control_response') this.answered(message)
    if (message?.['type'] === 'control_request') return this.inner.write(withHostMode(message))

    this.inner.write(
      message?.['type'] === 'user' ? `${JSON.stringify(this.withPluginCommand(message))}\n` : text,
    )
  }

  async stop(): Promise<void> {
    await this.inner.stop()
    await this.place.journal.done()
  }

  kill(): void {
    this.inner.kill()
  }

  private fromHost(message: Line): Line | null {
    if (message['type'] === JOURNAL_LINE) return this.keep(message)

    const reset = resetOf(message)

    if (reset !== null && SESSION.test(reset) && !this.place.isTaken(reset)) {
      this.sessions.add(reset)
      this.session = reset
    }

    const known = {
      ...message,
      ...(typeof message['session_id'] === 'string' &&
        !this.sessions.has(message['session_id']) && { session_id: this.session }),
      ...(reset !== null && { new_conversation_id: this.session }),
    }

    return message['type'] === 'control_request' ? this.askedFor(known) : known
  }

  private keep(message: Line): null {
    const { session_id: sessionId, text, to } = message

    if (typeof sessionId === 'string' && this.sessions.has(sessionId) && typeof text === 'string') {
      this.place.journal.keep(sessionId, text, typeof to === 'number' ? to : 0)
    }

    return null
  }

  private askedFor(message: Line): Line | null {
    const request = isRecord(message['request']) ? message['request'] : null
    const id = message['request_id']

    if (request?.['subtype'] !== 'can_use_tool' || typeof id !== 'string') return message

    const tool = typeof request['tool_name'] === 'string' ? request['tool_name'] : ''

    // Второй вопрос под тем же номером: «да» на первый открыло бы ворота ему.
    if (this.asked.has(id)) return null

    // Режим «принимать правки» CLI относит только к своим Write и Edit, а эти для него чужие.
    if (EDITS.includes(tool) && this.isOpenEdit(request['input'])) {
      this.inner.write(allowed(id, request['input']))

      return null
    }

    this.asked.set(id, { tool, input: request['input'] })

    // «Разрешить всегда» запомнил бы хозяин, а решает гость: предлагать нечего.
    return {
      ...message,
      request: { ...request, permission_suggestions: [], suppress_always_allow_rule: true },
    }
  }

  /** Правка, которую режим пропускает без вопроса; файлы, которые кто-то выполняет, - никогда. */
  private isOpenEdit(input: unknown): boolean {
    const { projectPath, mode } = this.place
    const file = isRecord(input) ? input['file_path'] : null

    if (mode() === 'bypassPermissions') return true

    return (
      EDIT_MODES.includes(mode()) &&
      typeof file === 'string' &&
      !isGuardedPath(projectPath, resolve(projectPath, file))
    )
  }

  private answered(message: Line) {
    const outer = isRecord(message['response']) ? message['response'] : {}
    const inner = isRecord(outer['response']) ? outer['response'] : {}
    const id = typeof outer['request_id'] === 'string' ? outer['request_id'] : ''
    const asked = this.asked.get(id)

    this.asked.delete(id)

    // Ответ на вопрос или план - не разрешение что-то сделать.
    if (asked && inner['behavior'] === 'allow' && !TALKS.includes(asked.tool)) {
      this.place.gate.approve(asked.tool, inner['updatedInput'] ?? asked.input)
    }
  }

  private withPluginCommand(message: Line): Line {
    const body = isRecord(message['message']) ? message['message'] : {}
    const { content } = body
    const renamed = (text: string) =>
      text.replace(/^\/([\w:-]+)/, (whole, name: string) => {
        const plain = name.replaceAll(':', '-')

        return this.place.commands.has(plain) ? `/${GUEST_PLUGIN}:${plain}` : whole
      })

    return {
      ...message,
      message: {
        ...body,
        content: Array.isArray(content)
          ? content.map((block: unknown) =>
              isRecord(block) && block['type'] === 'text' && typeof block['text'] === 'string'
                ? { ...block, text: renamed(block['text']) }
                : block,
            )
          : typeof content === 'string'
            ? renamed(content)
            : content,
      },
    }
  }
}

/**
 * Режим «авто» у хозяина не просим: решать о командах сама взялась бы модель у него, а руки её слову не
 * верят. Правки идут без вопроса, команды спрашивают человека.
 */
export const hostMode = (mode: PermissionMode): PermissionMode =>
  mode === 'auto' ? 'acceptEdits' : mode

const withHostMode = (message: Line): string => {
  const request = isRecord(message['request']) ? message['request'] : {}
  const known =
    request['subtype'] === 'set_permission_mode'
      ? { ...message, request: { ...request, mode: hostMode(request['mode'] as PermissionMode) } }
      : message

  return `${JSON.stringify(known)}\n`
}

const allowed = (requestId: string, input: unknown): string =>
  `${JSON.stringify({
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: requestId,
      response: { behavior: 'allow', updatedInput: input },
    },
  })}\n`
