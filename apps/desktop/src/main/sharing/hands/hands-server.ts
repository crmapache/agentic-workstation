import { randomUUID } from 'node:crypto'
import { join, relative } from 'node:path'

import type { PermissionMode } from '@shared/conversation'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import type { GuestHarness } from '../harness/guest-harness'
import type { GuestHooks, ToolOutcome } from '../harness/guest-hooks'
import type { Environment } from '../../process/shell-env'
import type { GatewayServer } from '../../connectors/gateway/gateway'
import { matchesGlob } from '../../harness/scan/globs'
import { readText } from '../../harness/scan/harness-files'
import type { FileEdit } from './hands-files'
import { said, SeenFiles, editForAgent, readForAgent, writeForAgent } from './hands-files'
import type { GatePlace } from './hands-gate'
import { HandsGate, HandsRefusal } from './hands-gate'
import { HandsShell } from './hands-shell'
import { HANDS_TOOLS } from './hands-tools'

/** Имя сервера рук в шлюзе гостя: инструменты у модели - `mcp__hands__Bash` и так далее. */
export const HANDS_SERVER = 'hands'

const GUIDE =
  'These tools work with the project of the user: its files and a shell on their computer. You have no other access to files or commands.'

const textField = (args: Record<string, unknown>, name: string): string => {
  const value = args[name]

  if (typeof value !== 'string') throw new HandsRefusal(`${name} must be a string.`)

  return value
}

const numberField = (args: Record<string, unknown>, name: string): number | undefined =>
  typeof args[name] === 'number' ? args[name] : undefined

/** Инструменты, о которых пишут хуки человека: их имена - как у Claude Code. */
const HOOKED: readonly string[] = ['Read', 'Write', 'Edit', 'Bash']

/** Прочитанный файл - хукам: у них строки без номеров. */
const readResponse = (path: string, { content }: CallToolResult): object => {
  const [first] = content

  if (first?.type !== 'text') return { type: 'image', file: { filePath: path } }

  const rows = first.text.split('\n')

  return {
    type: 'text',
    file: {
      filePath: path,
      content: rows.map((row) => row.replace(/^\d+\t/, '')).join('\n'),
      numLines: rows.length,
      startLine: Number(/^\d+/.exec(first.text)?.[0] ?? 1),
    },
  }
}

export type HandsOptions = {
  projectPath: string
  mode: () => PermissionMode
  harness: GuestHarness
  env: () => Promise<Environment>
  /** Своя папка разговора: вывод фоновых команд. */
  outputDir: string
  ask?: GatePlace['ask']
  hooks?: GuestHooks
  /** Файл изменён: лента, у которой диффа от агента нет, берёт его отсюда. */
  onEdit?: (tool: 'Write' | 'Edit', path: string, edit: FileEdit) => void
}

/**
 * Руки агента, который работает на чужом аккаунте (ADR 0309): файлы проекта и команды здесь, у гостя.
 * Один экземпляр на процесс разговора: помнит прочитанные файлы и сказанные правила.
 */
export class Hands {
  readonly gate: HandsGate
  readonly server: GatewayServer
  private readonly seen = new SeenFiles()
  private readonly shell: HandsShell
  private readonly toldRules = new Set<string>()

  constructor(private readonly options: HandsOptions) {
    const { harness } = options

    this.shell = new HandsShell(options.projectPath, options.env, options.outputDir)
    this.gate = new HandsGate({
      projectPath: options.projectPath,
      mode: options.mode,
      ...(options.ask && { ask: options.ask }),
      readable: [
        ...harness.scoped.map((rule) => rule.path),
        ...[...harness.skills, ...harness.agents, ...harness.commands].map((entry) => entry.path),
      ],
    })
    this.server = {
      instructions: () => GUIDE,
      tools: () => Promise.resolve(HANDS_TOOLS),
      call: (name, args, signal) => this.call(name, args, signal),
    }
  }

  dispose(): Promise<void> {
    return this.shell.dispose()
  }

  private async call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<CallToolResult> {
    try {
      return await this.run(name, args, signal)
    } catch (error) {
      if (!(error instanceof HandsRefusal)) console.warn('[sharing] руки не справились', error)

      return { ...said(error instanceof Error ? error.message : 'Failed.'), isError: true }
    }
  }

  private async run(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<CallToolResult> {
    const { hooks } = this.options

    // Спрашивают о том, что просил агент; хук человека мог поправить вход уже после.
    return hooks && HOOKED.includes(name)
      ? hooks.around(name, args, signal, (used) => this.act(name, args, used, signal))
      : (await this.act(name, args, args, signal)).result
  }

  private act(
    name: string,
    asked: Record<string, unknown>,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    if (name === 'Bash') return this.bash(asked, args, signal)
    if (name === 'Read') return this.read(args)
    if (name === 'Write') return this.write(asked, args)
    if (name === 'Edit') return this.edit(asked, args)

    if (name === 'KillBash') {
      const isKilled = this.shell.kill(textField(args, 'id'))
      const text = isKilled ? 'Stopped.' : 'It has already ended.'

      return Promise.resolve({ result: said(text), response: text })
    }

    throw new HandsRefusal(`There is no tool ${name}.`)
  }

  private async read(args: Record<string, unknown>): Promise<ToolOutcome> {
    const path = await this.gate.toRead(textField(args, 'file_path'))
    const range = { offset: numberField(args, 'offset'), limit: numberField(args, 'limit') }
    const result = await readForAgent(path, range, this.seen)

    return { result: await this.withRules(path, result), response: readResponse(path, result) }
  }

  private async write(
    asked: Record<string, unknown>,
    args: Record<string, unknown>,
  ): Promise<ToolOutcome> {
    const path = await this.gate.toChange('Write', textField(args, 'file_path'), asked)
    const content = textField(args, 'content')
    const { result, edit } = await writeForAgent(path, content, this.seen)

    this.options.onEdit?.('Write', path, edit)

    return {
      result: await this.withRules(path, result),
      response: {
        type: edit.before === null ? 'create' : 'update',
        filePath: path,
        content,
        originalFile: edit.before,
        structuredPatch: [],
        userModified: false,
      },
    }
  }

  private async edit(
    asked: Record<string, unknown>,
    args: Record<string, unknown>,
  ): Promise<ToolOutcome> {
    const path = await this.gate.toChange('Edit', textField(args, 'file_path'), asked)
    const from = textField(args, 'old_string')
    const to = textField(args, 'new_string')
    const all = args['replace_all'] === true
    const { result, edit } = await editForAgent(path, { from, to, all }, this.seen)

    this.options.onEdit?.('Edit', path, edit)

    return {
      result: await this.withRules(path, result),
      response: {
        filePath: path,
        oldString: from,
        newString: to,
        originalFile: edit.before,
        structuredPatch: [],
        userModified: false,
        replaceAll: all,
      },
    }
  }

  private async bash(
    asked: Record<string, unknown>,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    const command = textField(args, 'command')

    await this.gate.toRun(asked)

    if (args['run_in_background'] === true) {
      const { id, file } = await this.shell.start(command, signal)

      this.gate.allowReading(file)

      return {
        result: said(`Started in the background with id ${id}. Its output goes to ${file}.`),
        response: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: id },
      }
    }

    const ran = await this.shell.run(command, numberField(args, 'timeout'), signal)

    return {
      result: { ...said(ran.text), ...(ran.failed && { isError: true }) },
      response: { stdout: ran.stdout, stderr: ran.stderr, interrupted: false, isImage: false },
    }
  }

  /** Правила под файлы Claude Code подгружает к первому подходящему файлу - здесь это делают руки. */
  private async withRules(path: string, result: CallToolResult): Promise<CallToolResult> {
    const { harness, projectPath } = this.options
    const inProject = relative(projectPath, path).replaceAll('\\', '/')
    const due = harness.scoped.filter(
      (rule) =>
        !this.toldRules.has(rule.path) && rule.globs.some((glob) => matchesGlob(inProject, glob)),
    )

    if (due.length === 0) return result

    for (const rule of due) this.toldRules.add(rule.path)

    const texts = await Promise.all(
      due.map(async ({ path: file }) => `Contents of ${file}:\n\n${(await readText(file)) ?? ''}`),
    )
    const note = `<system-reminder>\nRules of the user for this file:\n\n${texts.join('\n\n')}\n</system-reminder>`

    return { ...result, content: [...result.content, { type: 'text', text: note }] }
  }
}

export const outputDirOf = (dataDir: string, conversationId: string): string =>
  join(dataDir, 'sharing', 'output', conversationId, randomUUID())
