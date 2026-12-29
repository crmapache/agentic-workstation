import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

import { SPAWN_DETACHED } from '../platform'
import { launchTarget } from '../windows/cmd-launch'
import { ProcessGroup } from './process-group'
import { RPC_STDERR_TAIL_CHARS, RPC_STDIN_CLOSE_GRACE_MS } from './process.constants'
import type { Environment } from './shell-env'

export type LineEvents = {
  onLine: (line: string) => void
  onExit: (code: number | null, stderrTail: string) => void
}

/**
 * Строки процесса агента: откуда они - не знает тот, кто их читает. Местный процесс - ChildLines,
 * процесс на компьютере хозяина общего аккаунта (ADR 0309) - канал связи двух IDE.
 */
export type LineTransport = {
  /** Слушать строки; зовётся один раз, сразу после создания. */
  listen: (events: LineEvents) => void
  write: (text: string) => void
  readonly isAlive: boolean
  readonly isStopping: boolean
  /** Последние строки stderr: причина отказа или падения. */
  readonly stderr: string
  /** Мягко: закрыть ввод, дать дописать, потом сигнал. */
  stop: () => Promise<void>
  kill: () => void
}

export type ChildSpec = { binary: string; args: string[]; cwd: string; env: Environment }

/** Процесс на этом компьютере в группе процессов IDE: выход IDE его дождётся. */
export class ChildLines implements LineTransport {
  private readonly child: ChildProcessWithoutNullStreams
  private readonly group: ProcessGroup
  private stderrTail = ''
  private exited = false

  /**
   * ending - как гаснуть: gentle - закрыть ввод и дать дописать журнал (Codex, агенты ACP), at-once -
   * сразу сигнал (Claude Code: конец ввода он принял бы за конец разговора и ждал фоновую работу).
   */
  constructor(
    spec: ChildSpec,
    private readonly ending: 'gentle' | 'at-once' = 'gentle',
  ) {
    // CLI из npm на Windows - обёртка .cmd: её запускает cmd.exe.
    const target = launchTarget(spec.binary, spec.args)

    this.child = spawn(target.file, target.args, {
      cwd: spec.cwd,
      env: spec.env,
      detached: SPAWN_DETACHED,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsVerbatimArguments: target.verbatim,
    })
    this.group = new ProcessGroup(this.child)
  }

  listen(events: LineEvents): void {
    createInterface({ input: this.child.stdout }).on('line', events.onLine)
    this.child.stderr.setEncoding('utf8')
    this.child.stderr.on('data', (chunk: string) => this.note(chunk))
    // Ошибка записи в stdin умершего процесса: сам выход придёт событием close.
    this.child.stdin.on('error', () => undefined)
    this.child.on('error', (error: Error) => this.note(`\n${error.message}`))
    this.child.on('close', (code) => {
      this.exited = true
      events.onExit(code, this.stderrTail)
    })
  }

  get isAlive(): boolean {
    return !this.exited && !this.group.isStopping
  }

  get isStopping(): boolean {
    return this.group.isStopping && !this.exited
  }

  get stderr(): string {
    return this.stderrTail
  }

  write(text: string): void {
    if (!this.exited) this.child.stdin.write(text)
  }

  async stop(): Promise<void> {
    if (this.exited) return
    if (this.ending === 'at-once') return this.group.stop()

    this.child.stdin.end()
    await Promise.race([this.group.closed, delay(RPC_STDIN_CLOSE_GRACE_MS)])

    if (!this.exited) await this.group.stop()
  }

  kill(): void {
    this.group.kill()
  }

  private note(chunk: string) {
    this.stderrTail = (this.stderrTail + chunk).slice(-RPC_STDERR_TAIL_CHARS)
  }
}
