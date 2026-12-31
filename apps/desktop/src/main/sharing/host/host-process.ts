import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'

import { isRecord } from '@shared/records'

import { SPAWN_DETACHED } from '../../platform'
import type { Channel } from '../wire/channels'
import { InOrder } from '../wire/in-order'
import { LineSplitter } from '../wire/line-splitter'
import { ProcessGroup } from '../../process/process-group'
import type { Environment } from '../../process/shell-env'
import type { LineFence } from './fence'
import type { Command, SandboxPlan } from './sandbox'
import { sandboxed } from './sandbox'

const STDERR_TAIL_CHARS = 2000

/** Закрыли stdin - агент дописывает разговор; не вышел за это время - сигнал. */
const EXIT_GRACE_MS = 5_000

/** Строки гостя, пока агент отвечает на просьбу хозяина: сообщение с картинками и немного сверху. */
const HELD_MAX_CHARS = 64 * 1024 * 1024

const UNREAD_MAX_BYTES = 128 * 1024 * 1024

/** Всё, что нужно, чтобы поднять агента для гостя: собирает хозяин, а не гость. */
export type AgentRecipe = {
  command: Command
  cwd: string
  env: Environment
  sandbox: SandboxPlan
  fence: LineFence
  /**
   * Просьба самого хозяина между приветствием и первой строкой гостя: где агенту выполнять команды.
   * Пока агент не ответил, строки гостя ждут; отказал - работать ему негде, и процесс гаснет.
   */
  opening?: { after: string; request: { id: string; method: string; params: object } } | null
  extra?: ExtraLines
  turn?: TurnWatch
}

/** Агент, чей конец хода говорит не всё: хозяин дочитывает причину и правит строку до гостя. */
export type TurnWatch = {
  /** Строка гостя, которая ушла агенту. */
  started: (message: Record<string, unknown>) => void
  /** Строка агента: чем её заменить; null - идёт как есть. */
  ended: (message: Record<string, unknown>) => Promise<Record<string, unknown>> | null
}

/** Строки гостю сверх потока агента: копия переписки по ходу работы и на выходе. */
export type ExtraLines = {
  /** Пора ли после этой строки агента. */
  after: (message: Record<string, unknown>) => boolean
  lines: () => Promise<object[]>
}

const parse = (line: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(line)

    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

/**
 * Процесс агента у хозяина на канале гостя: строки в обе стороны, каждая - через забор. Не JSON не
 * идёт ни туда, ни обратно. Канал закрылся (отзыв, гость ушёл) - процесс гаснет сразу.
 */
export class HostProcess {
  readonly closed: Promise<void>
  private readonly child: ChildProcessWithoutNullStreams
  private readonly group: ProcessGroup
  private stderrTail = ''
  private graceTimer: NodeJS.Timeout | null = null
  /** Строки гостя, ждущие ответа на просьбу хозяина; null - ждать нечего. */
  private held: Record<string, unknown>[] | null = null
  private heldChars = 0
  private sending: Promise<void> = Promise.resolve()
  /** Строки агента гостю - по порядку, и когда одну из них дочитывают. */
  private readonly leaving = new InOrder()

  constructor(
    private readonly channel: Channel,
    private readonly recipe: AgentRecipe,
    private readonly watch: {
      /** Каждая строка агента гостю: по ним считают расход ключа. */
      onAgent?: (message: Record<string, unknown>) => void
      /** Каждая строка гостя, которая дошла до агента. */
      onGuest?: (message: Record<string, unknown>) => void
      /** Почему модели сейчас нельзя работать (потолок дня); null - можно. */
      refusal?: () => string | null
      /** Что сказать гостю, когда агенту не дойти до его компьютера. */
      lost?: string
    } = {},
  ) {
    const command = sandboxed(recipe.command, recipe.sandbox)

    this.child = spawn(command.file, command.args, {
      cwd: recipe.cwd,
      env: recipe.env,
      detached: SPAWN_DETACHED,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.group = new ProcessGroup(this.child)
    this.closed = new Promise((resolve) => this.child.once('close', () => resolve()))
    this.listenToAgent()
    this.listenToGuest()
  }

  stop(): Promise<void> {
    return this.group.stop()
  }

  private listenToAgent() {
    const { fence } = this.recipe
    const lines = new LineSplitter((line) => {
      const incoming = parse(line)

      if (!incoming) return
      if (this.isOpeningAnswer(incoming)) return this.opened(incoming)

      const message =
        incoming['method'] === undefined && fence.onResponse
          ? fence.onResponse(incoming, (request) => this.toAgent(request))
          : incoming

      if (!message) return

      const answer = fence.answerAgent?.(message)

      if (answer) return this.toAgent(answer)

      const amended = this.recipe.turn?.ended(message)

      this.leaving.next(() =>
        amended ? amended.then((one) => this.pass(one)) : this.pass(message),
      )
    })

    this.child.stdout.on('data', (bytes: Buffer) => this.feed(lines, bytes))
    this.child.stderr.setEncoding('utf8')
    this.child.stderr.on('data', (chunk: string) => this.note(chunk))
    this.child.stdin.on('error', () => undefined)
    this.child.on('error', (error: Error) => this.note(`\n${error.message}`))
    this.child.on('close', (code) => {
      if (this.graceTimer) clearTimeout(this.graceTimer)

      // Хвост stderr уходит гостю причиной; где у хозяина дом, гостю знать незачем.
      const reason = this.stderrTail.trim().replaceAll(homedir(), '~').slice(-500)

      this.leaving.next(() => this.sendExtra().finally(() => this.channel.close({ reason, code })))
    })
  }

  private pass(message: Record<string, unknown>) {
    const shown = this.recipe.fence.fromAgent(message)

    if (!shown) return

    this.watch.onAgent?.(message)
    this.toGuest(shown)
    if (this.recipe.extra?.after(message)) void this.sendExtra()
  }

  private listenToGuest() {
    const lines = new LineSplitter((line) => {
      const message = parse(line)

      if (!message) return
      if (!this.held) return this.takeGuest(message)

      this.held.push(message)
      this.heldChars += line.length
      if (this.heldChars > HELD_MAX_CHARS) void this.stop()
    })

    this.channel.listen({
      onData: (bytes) => this.feed(lines, bytes),
      onEnd: () => {
        this.child.stdin.end()
        this.graceTimer = setTimeout(() => void this.stop(), EXIT_GRACE_MS)
      },
      onClose: () => void this.stop(),
    })
  }

  private takeGuest(message: Record<string, unknown>) {
    const { fence, opening } = this.recipe
    const refusal = fence.startsTurn(message) ? (this.watch.refusal?.() ?? null) : null

    if (refusal !== null) {
      return this.toGuest(fence.refuse(message, refusal))
    }

    const verdict = fence.fromGuest(message)

    if ('reply' in verdict) return this.toGuest(verdict.reply)
    if (!('pass' in verdict)) return

    this.toAgent(verdict.pass)
    this.recipe.turn?.started(verdict.pass as Record<string, unknown>)
    this.watch.onGuest?.(verdict.pass as Record<string, unknown>)

    if (opening && message['method'] === opening.after) {
      this.held = []
      this.toAgent(opening.request)
    }
  }

  /** По одной просьбе за раз: две разом прочли бы один и тот же кусок. */
  private sendExtra(): Promise<void> {
    this.sending = this.sending
      .then(async () => {
        for (const line of (await this.recipe.extra?.lines()) ?? []) this.toGuest(line)
      })
      .catch((error: unknown) => console.warn('[sharing] копия переписки не ушла гостю', error))

    return this.sending
  }

  private isOpeningAnswer(message: Record<string, unknown>): boolean {
    const { opening } = this.recipe

    return !!opening && message['method'] === undefined && message['id'] === opening.request.id
  }

  private opened(message: Record<string, unknown>) {
    const held = this.held ?? []

    this.held = null

    if (message['error'] !== undefined) {
      console.warn('[sharing] агенту негде работать у гостя', message['error'])
      this.note(`\n${this.watch.lost ?? 'The agent could not reach this computer.'}`)

      return void this.stop()
    }

    for (const one of held) this.takeGuest(one)
  }

  private toGuest(message: object) {
    this.channel.write(Buffer.from(`${JSON.stringify(message)}\n`, 'utf8'))
  }

  private toAgent(message: object) {
    this.child.stdin.write(`${JSON.stringify(message)}\n`)

    // Процесс не читает, а гость всё шлёт: копилось бы здесь.
    if (this.child.stdin.writableLength > UNREAD_MAX_BYTES) void this.stop()
  }

  private feed(lines: LineSplitter, bytes: Buffer) {
    try {
      lines.push(bytes)
    } catch (error) {
      console.warn('[sharing] поток агента не разобрался - процесс остановлен', error)
      void this.stop()
    }
  }

  private note(chunk: string) {
    this.stderrTail = (this.stderrTail + chunk).slice(-STDERR_TAIL_CHARS)
  }
}
