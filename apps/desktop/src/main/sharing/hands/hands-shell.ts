import { randomUUID } from 'node:crypto'
import { rm, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { Environment } from '../../process/shell-env'
import { ShellCommand } from '../../agents/shell/shell-command'
import type { ShellOutput, ShellOutcome } from '../../agents/shell/shell-command'
import { HandsRefusal } from './hands-gate'

const TIMEOUT_MS = 120_000

const TIMEOUT_MAX_MS = 600_000

/** Сколько вывода уходит модели: начало и конец, середина длинного лога ей не нужна. */
const OUTPUT_CHARS = 30_000

const shortened = (text: string): string => {
  if (text.length <= OUTPUT_CHARS) return text

  const half = OUTPUT_CHARS / 2

  return `${text.slice(0, half)}\n\n[${text.length - OUTPUT_CHARS} characters cut]\n\n${text.slice(-half)}`
}

const textOf = ({ stdout, stderr }: ShellOutput): string =>
  [stdout.trimEnd(), stderr.trimEnd()].filter(Boolean).join('\n')

const outcomeText = (outcome: ShellOutcome, timedOut: boolean): string => {
  const output = shortened(textOf(outcome))
  const end = timedOut
    ? 'The command was stopped: it ran out of time.'
    : outcome.status === 'failed'
      ? 'The command did not start.'
      : outcome.exitCode
        ? `Exit code ${outcome.exitCode}`
        : ''

  return [output, end].filter(Boolean).join('\n') || '(no output)'
}

/** Команды агента в папке проекта гостя: обычные ждут конца, фоновые пишут вывод в файл. */
export class HandsShell {
  private readonly foreground = new Set<ShellCommand>()
  private readonly background = new Map<string, ShellCommand>()
  private closed = false

  constructor(
    private readonly cwd: string,
    private readonly env: () => Promise<Environment>,
    /** Куда писать вывод фоновых команд. */
    private readonly outputDir: string,
  ) {}

  async run(
    command: string,
    timeoutMs: number | undefined,
    signal: AbortSignal,
  ): Promise<{ text: string; failed: boolean; stdout: string; stderr: string }> {
    const env = await this.env()

    this.checkOpen(signal)

    const shell = new ShellCommand(command, this.cwd, env, () => undefined)
    let timedOut = false
    const timer = setTimeout(
      () => {
        timedOut = true
        shell.stop()
      },
      Math.min(timeoutMs ?? TIMEOUT_MS, TIMEOUT_MAX_MS),
    )
    const stop = () => shell.stop()

    this.foreground.add(shell)
    signal.addEventListener('abort', stop)

    const outcome = await shell.finished

    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    this.foreground.delete(shell)

    return {
      text: outcomeText(outcome, timedOut),
      failed: timedOut || outcome.status !== 'done' || outcome.exitCode !== 0,
      stdout: outcome.stdout,
      stderr: outcome.stderr,
    }
  }

  /** Запустить и вернуться сразу: вывод - в файле, который агент читает, когда нужно. */
  async start(command: string, signal: AbortSignal): Promise<{ id: string; file: string }> {
    const id = randomUUID().slice(0, 8)
    const file = join(this.outputDir, `${id}.txt`)
    let writing = Promise.resolve()
    let latest = ''
    const keep = (text: string) => {
      latest = text
      writing = writing.then(() => writeFile(file, latest)).catch(() => undefined)
    }

    const env = await this.env()

    this.checkOpen(signal)
    await mkdir(this.outputDir, { recursive: true })
    await writeFile(file, '')
    this.checkOpen(signal)

    const shell = new ShellCommand(command, this.cwd, env, (output) => keep(textOf(output)))

    this.background.set(id, shell)
    void shell.finished.then((outcome) => {
      this.background.delete(id)
      keep(`${outcomeText(outcome, false)}\n[the command has ended]`)
    })

    return { id, file }
  }

  /** false - такой команды нет или она уже кончилась. */
  kill(id: string): boolean {
    const shell = this.background.get(id)

    shell?.stop()

    return shell !== undefined
  }

  /** Пока готовилось окружение, ход остановили или ключ отозвали: команде уже не место. */
  private checkOpen(signal: AbortSignal) {
    if (this.closed || signal.aborted) throw new HandsRefusal('The command was stopped.')
  }

  /** Разговор кончился: ничего из запущенного агентом не остаётся, и вывода команд тоже. */
  async dispose(): Promise<void> {
    this.closed = true

    const shells = [...this.foreground, ...this.background.values()]

    for (const shell of shells) shell.stop()

    await Promise.all(shells.map((shell) => shell.finished))
    await rm(this.outputDir, { recursive: true, force: true })
  }
}
