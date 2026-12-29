import { createHash, randomUUID } from 'node:crypto'
import { rm, unlink } from 'node:fs/promises'
import { join } from 'node:path'

import type { ProviderId } from '@shared/providers'

import { randomToken } from '../oauth/pkce'
import type { ToolGuard } from './guarded'
import { writeMcpConfig, claudeMcpConfig } from './mcp-config'
import type { GatewayEntry } from './mcp-config'

/**
 * Процесс провайдера со своим ключом: проект, в котором он работает, и id для его процессов
 * команд. released - процесс кончился: вызов, который успел пройти проверку ключа раньше,
 * не должен поднять ему новый процесс команды - гасить его было бы уже некому. workDir,
 * conversationId и provider - чей это процесс (LaunchOwner); пока не названы - проект и null.
 */
export type Launch = {
  id: string
  projectPath: string
  workDir: string
  conversationId: string | null
  provider: ProviderId | null
  released: boolean
  /** Допуск процесса (ADR 0114); нет - коннекторы его проекта, как у любого разговора. */
  grant?: LaunchGrant | null
  guard?: ToolGuard | null
}

/**
 * Вход процесса с допуском (ADR 0177): записи хранилища, которыми он может войти на сайт, - только
 * они и мимо проекта процесса; who - кто он в журнале записи и в карточке вопроса; typed - IDE
 * знает, что процесс начал входить (секрет набран), и говорит об этом человеку.
 */
export type PinnedSignIn = {
  entries: readonly string[]
  who: string
  typed?: () => void
}

/**
 * Закрепление процесса: профиль Chrome, где он работает, сайты, куда ему можно ходить, и вход.
 * Процесс с закреплением набирает в страницу только секреты хранилища по ссылке, свой текст - нет.
 */
export type LaunchPin = {
  /** Профиль Chrome; модель не уйдёт в другой. null - как обычно. */
  browserProfile: string | null
  /** Хосты, куда можно открыть и перейти (с их доменом); пусто - куда угодно. */
  hosts: readonly string[]
  /** Чем войти, если страница попросит; нет - хранилище процессу закрыто. */
  signIn?: PinnedSignIn | null
}

/**
 * Допуск процесса, которому IDE выдала ровно то, что ему нужно (фоновое чтение календаря ИИ):
 * сервер → его инструменты, мимо доступности коннекторов по проектам, и закрепление.
 */
export type LaunchGrant = {
  tools: ReadonlyMap<string, readonly string[]>
  pin: LaunchPin
}

/**
 * Чей процесс: разговор (id вкладки панели, сессия сценария) и папка, где он работает
 * (проект, у сценария - его worktree). По разговору источник держит своё между процессами
 * одного разговора, по папке - решает, какие файлы с диска можно отдать (браузер). provider -
 * чей это CLI: капсула Computer Use говорит, кто на экране (ADR 0253).
 */
export type LaunchOwner = {
  conversationId: string
  workDir: string
  provider: ProviderId
  /** Процесс на чужом компьютере (ADR 0309): каждый вызов коннектора сверяет IDE. */
  guard?: ToolGuard
}

/**
 * Ключ шлюза одного процесса. own - назвать разговор процесса; зовётся сразу после выдачи
 * ключа, до подъёма CLI, - вызовов по ключу ещё нет. release - процесс кончился (разговор
 * может поднять следующий), idle - работа разговора встала (ни хода, ни фоновых агентов),
 * end - кончился сам разговор: его вкладку закрыли. idle и end можно звать и после release -
 * разговор переживает свои процессы.
 */
export type GatewayLaunch = {
  /** Серверы шлюза для процесса - у провайдера, который берёт их флагами запуска (Codex). */
  servers: readonly GatewayEntry[]
  /** Ключ процесса: у такого провайдера - только в памяти и окружении процесса, не на диске. */
  token: string
  /**
   * Правила «разрешено всегда» для CLI (`--allowedTools`): серверы IDE, о которых человека
   * спрашивать незачем, - уведомления самому себе (ADR 0069).
   */
  allowed: readonly string[]
  own: (owner: LaunchOwner) => void
  release: () => void
  idle: () => void
  end: () => void
}

/** Ключ шлюза с файлом для `--mcp-config` (Claude Code): ключ - внутри файла. */
export type McpLaunch = GatewayLaunch & { path: string }

const digest = (token: string): string => createHash('sha256').update(token).digest('hex')

/**
 * Ключи шлюза по процессам провайдера (ADR 0029). У каждого процесса разговора свой
 * случайный ключ, и по нему шлюз знает проект: ключ одного проекта не вычислить из пути
 * другого. Это фильтр видимости, а не песочница: файл конфига чужого процесса лежит в
 * userData того же пользователя, и процесс с Bash его прочтёт. Ключи хранятся хешами:
 * поиск по хешу не выдаёт сам ключ временем ответа.
 */
export class GatewayLaunches {
  private readonly launches = new Map<string, Launch & { file: string | null }>()

  constructor(
    private readonly dir: string,
    /** Процесс кончился: его процессы команд больше не нужны. */
    private readonly released: (launch: Launch) => void,
    /** Работа разговора встала: показывать человеку работу агента больше нечего. */
    private readonly idled: (conversationId: string) => void,
    /** Разговор закрыт насовсем: держать для него больше нечего. */
    private readonly ended: (conversationId: string) => void,
  ) {}

  /** Файлы прошлых запусков IDE: их ключи шлюз уже не примет, а лежать им незачем. */
  async clear(): Promise<void> {
    await rm(this.dir, { recursive: true, force: true })
  }

  /** Выдать процессу ключ и записать его конфиг. Не записался - ключ не выдан. */
  async issue(
    projectPath: string,
    entries: readonly GatewayEntry[],
    allowed: readonly string[] = [],
  ): Promise<McpLaunch> {
    const token = randomToken()
    const file = join(this.dir, `${randomUUID()}.json`)
    const launch = this.register(projectPath, entries, allowed, token, file, null)

    try {
      await writeMcpConfig(file, claudeMcpConfig(entries, token))
    } catch (error) {
      // Процесс с этим ключом не поднимется: снять молча, как будто не выдавали.
      this.launches.delete(digest(token))
      throw error
    }

    return { ...launch, path: file }
  }

  /** Выдать ключ без файла - процессу, который берёт серверы флагами, а ключ из окружения. */
  issueInMemory(
    projectPath: string,
    entries: readonly GatewayEntry[],
    allowed: readonly string[] = [],
    grant: LaunchGrant | null = null,
  ): GatewayLaunch {
    return this.register(projectPath, entries, allowed, randomToken(), null, grant)
  }

  find(token: string): Launch | null {
    return this.launches.get(digest(token)) ?? null
  }

  private register(
    projectPath: string,
    servers: readonly GatewayEntry[],
    allowed: readonly string[],
    token: string,
    file: string | null,
    grant: LaunchGrant | null,
  ): GatewayLaunch {
    const key = digest(token)
    const launch = {
      id: randomUUID(),
      projectPath,
      workDir: projectPath,
      conversationId: null as string | null,
      provider: null as ProviderId | null,
      released: false,
      guard: null as ToolGuard | null,
      grant,
      file,
    }

    this.launches.set(key, launch)

    return {
      servers,
      token,
      allowed,
      own: ({ conversationId, workDir, provider, guard }) => {
        launch.conversationId = conversationId
        launch.workDir = workDir
        launch.provider = provider
        launch.guard = guard ?? null
      },
      release: () => this.release(key),
      idle: () => {
        if (launch.conversationId) this.idled(launch.conversationId)
      },
      end: () => {
        if (launch.conversationId) this.ended(launch.conversationId)
      },
    }
  }

  private release(key: string): void {
    const launch = this.launches.get(key)

    if (!launch) return

    this.launches.delete(key)
    launch.released = true
    if (launch.file) void unlink(launch.file).catch(() => undefined)
    this.released(launch)
  }
}

/**
 * Ключ шлюза процесса с частью серверов: разовому вопросу - только те, чьи инструменты ему
 * разрешены, остальных процесс не увидит вовсе (servers пусто - коннекторов нет, ключ сразу
 * отзывается). servers нет - все серверы проекта.
 */
export const onlyServers = (
  launch: GatewayLaunch | null,
  servers: readonly string[] | undefined,
): GatewayLaunch | null => {
  if (!launch || servers === undefined) return launch

  const kept = launch.servers.filter((server) => servers.includes(server.name))

  if (kept.length > 0) return { ...launch, servers: kept }

  launch.release()

  return null
}
