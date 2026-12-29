import { createHash } from 'node:crypto'
import { lstat, realpath } from 'node:fs/promises'
import { sep, join, dirname, resolve, basename, isAbsolute } from 'node:path'

import type { PermissionMode } from '@shared/conversation'

import { toolError } from '../../connectors/connector-source'
import type { ToolGuard } from '../../connectors/gateway/guarded'
import { isGuardedPath } from './guarded-paths'

export type HandsTool = 'Read' | 'Write' | 'Edit' | 'Bash' | 'KillBash'

/** Отказ рук: текст видит модель и поправляет вызов. */
export class HandsRefusal extends Error {}

/** Режимы, в которых человек заранее разрешил правки файлов проекта. */
const EDITS_ALLOWED: readonly PermissionMode[] = ['acceptEdits', 'auto', 'bypassPermissions']

/**
 * Режим, в котором команды идут без вопроса. «Авто» - нет: там решает модель у хозяина, а её слово здесь не
 * в счёт.
 */
const COMMANDS_ALLOWED: readonly PermissionMode[] = ['bypassPermissions']

/** Поля в одном порядке: вызов приходит вторым путём, и порядок в нём мог смениться. */
const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable)
  if (typeof value !== 'object' || value === null) return value

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, inner]) => inner !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, inner]) => [name, stable(inner)]),
  )
}

const keyOf = (tool: string, input: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify([tool, stable(input)]))
    .digest('hex')

const codeOf = (error: unknown): unknown =>
  error instanceof Error && 'code' in error ? error.code : null

/**
 * Настоящий путь файла, которого может ещё не быть: ссылка в его папке уводила бы наружу. Нет самого
 * файла - путь по папке; ссылка в никуда, круг ссылок и нет доступа - отказ: куда она ведёт,
 * неизвестно.
 */
const realOf = async (path: string): Promise<string> => {
  try {
    return await realpath(path)
  } catch (error) {
    if (codeOf(error) !== 'ENOENT') throw new HandsRefusal(`${path} cannot be opened.`)

    const isLink = await lstat(path).then(
      (info) => info.isSymbolicLink(),
      () => false,
    )

    if (isLink) throw new HandsRefusal(`${path} is a link that leads nowhere.`)

    const parent = dirname(path)

    return parent === path ? path : join(await realOf(parent), basename(path))
  }
}

export type GatePlace = {
  projectPath: string
  /** Режим разрешений разговора, как его поставил человек здесь. */
  mode: () => PermissionMode
  /** Что ещё можно читать: файлы харнеса и вывод фоновых команд. */
  readable: readonly string[]
  /**
   * Спросить человека самим: у агентов ACP (Kimi, Antigravity) вопрос не несёт того, что исполнится, -
   * ворота показывают настоящий вызов. Нет - «да» приходит вопросом самого агента (Claude Code).
   */
  ask?: (tool: string, input: Record<string, unknown>) => Promise<boolean>
}

/**
 * Ворота рук у гостя (ADR 0309). Агент работает у хозяина, и его слово «человек разрешил» здесь
 * ничего не значит: вызов проходит, только если это разрешил режим разговора или сам человек
 * нажал «да» именно на этот вызов в своём окне. Разрешение одноразовое.
 */
export class HandsGate {
  private readonly approved = new Map<string, number>()
  private readonly readable: Set<string>

  constructor(private readonly place: GatePlace) {
    this.readable = new Set(place.readable)
  }

  /** Человек разрешил этот вызов в окне. */
  approve(tool: string, input: unknown): void {
    const key = keyOf(tool, input)

    this.approved.set(key, (this.approved.get(key) ?? 0) + 1)
  }

  allowReading(path: string): void {
    this.readable.add(path)
  }

  /** Можно ли читать; путь - настоящий, по нему и читать. */
  async toRead(path: string): Promise<string> {
    const real = await this.pathOf(path)

    if (await this.isInside(real)) return real

    for (const allowed of this.readable) {
      if ((await realOf(allowed).catch(() => null)) === real) return real
    }

    throw new HandsRefusal(
      `${path} is outside the project. Read it with a Bash command if you need it: the user will be asked.`,
    )
  }

  /** Можно ли менять файл; только в папке проекта. */
  async toChange(
    tool: 'Write' | 'Edit',
    path: string,
    input: Record<string, unknown>,
  ): Promise<string> {
    const real = await this.pathOf(path)

    if (!(await this.isInside(real))) {
      throw new HandsRefusal(`${path} is outside the project folder ${this.place.projectPath}.`)
    }

    const isGuarded = isGuardedPath(await realOf(this.place.projectPath), real)

    await this.require(tool, input, isGuarded ? COMMANDS_ALLOWED : EDITS_ALLOWED)

    return real
  }

  toRun(input: Record<string, unknown>): Promise<void> {
    return this.require('Bash', input, COMMANDS_ALLOWED)
  }

  /** Те же ворота у коннекторов гостя: шлюз зовёт их перед каждым вызовом, читающим тоже. */
  guard: ToolGuard = async ({ server, tool, args }, run) => {
    try {
      await this.require(`mcp__${server}__${tool}`, args, COMMANDS_ALLOWED)
    } catch (error) {
      if (error instanceof HandsRefusal) return toolError(error.message)

      throw error
    }

    return run(args)
  }

  private async require(
    tool: string,
    input: Record<string, unknown>,
    modes: readonly PermissionMode[],
  ): Promise<void> {
    if (modes.includes(this.place.mode())) return

    const key = keyOf(tool, input)
    const left = this.approved.get(key) ?? 0

    if (left === 0 && this.place.ask) {
      if (await this.place.ask(tool, input)) return

      throw new HandsRefusal(
        'The user refused this call. Do not try it again; ask them what to do.',
      )
    }

    if (left === 0) {
      throw new HandsRefusal(
        'The user has not allowed this call. Ask for permission and try again.',
      )
    }

    if (left === 1) this.approved.delete(key)
    else this.approved.set(key, left - 1)
  }

  private pathOf(path: string): Promise<string> {
    return realOf(isAbsolute(path) ? path : resolve(this.place.projectPath, path))
  }

  private async isInside(real: string): Promise<boolean> {
    const root = await realOf(this.place.projectPath)

    return real === root || real.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)
  }
}
