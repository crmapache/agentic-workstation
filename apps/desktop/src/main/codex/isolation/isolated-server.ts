import { isRecord } from '@shared/records'

import type { AppServerSpawn, AppServerEvents } from '../app-server/app-server-process'
import { AppServerProcess } from '../app-server/app-server-process'
import { HarnessRefusal } from '../../project-harness/harness-refusal'
import { personalHooks, foreignSources, personalSkills, untrustedHooks } from './codex-audit'
import type { CodexSignIn } from './codex-tokens'

/** Просьба процесса о свежем токене: прежний сервер больше не принимает. */
const REFRESH = 'account/chatgptAuthTokens/refresh'

/**
 * Вызовы, с которыми модель получает контекст: перед ними личных скиллов быть не должно, а хуки
 * проекта должны быть в деле.
 */
const SPEAKING = new Set(['turn/start', 'thread/compact/start', 'review/start'])

/** Ответы, где поток называет прочитанные инструкции. */
const OPENING = new Set(['thread/start', 'thread/resume', 'thread/fork'])

export type IsolatedGuard = {
  /** Папка процесса: по ней Codex ищет скиллы и хуки. */
  cwd: string
  /** Папки, чьи инструкции - проектные. */
  roots: readonly string[]
  /** Скиллы IDE: корень для Codex и он же без ссылок. */
  ideSkills: readonly string[]
  signIn: (isRefresh: boolean) => Promise<CodexSignIn>
}

/**
 * Процесс Codex без личного слоя (ADR 0319): вход ему даёт IDE, скиллы из домашней папки выключены в
 * его профиле, а перед каждым ходом и каждым потоком проверено, что личного он не видит. Для
 * остального кода это тот же app-server: чат, прогон и разовый вопрос разницы не знают.
 */
export class IsolatedCodexServer extends AppServerProcess {
  /** Потоки, которые процесс начал, продолжил или ответвил. */
  readonly threads = new Set<string>()
  private sweeping: Promise<void> | null = null

  private constructor(
    spawnSpec: AppServerSpawn,
    events: AppServerEvents,
    private readonly guard: IsolatedGuard,
  ) {
    super(spawnSpec, {
      ...events,
      onServerRequest: (id, method, params) => {
        if (method !== REFRESH) return events.onServerRequest(id, method, params)

        guard.signIn(true).then(
          // Ответ просьбы - те же поля без вида входа.
          ({ type: _type, ...tokens }) => this.respond(id, tokens),
          (error: unknown) => {
            console.warn('[codex] вход для процесса проекта не обновился:', error)
            this.respondError(id, -32_000, 'The sign-in could not be refreshed')
          },
        )
      },
    })
  }

  /** Поднять и проверить; отрезать не вышло - процесс гаснет, наверх идёт HarnessRefusal. */
  static async open(
    spawnSpec: AppServerSpawn,
    events: AppServerEvents,
    guard: IsolatedGuard,
  ): Promise<IsolatedCodexServer> {
    const server = new IsolatedCodexServer(spawnSpec, events, guard)

    try {
      await server.plain('account/login/start', await guard.signIn(false))
      await server.plain('skills/extraRoots/set', { extraRoots: guard.ideSkills.slice(0, 1) })
      await server.sweep()
      await server.refuseHooks()
      await server.trustHooks()
    } catch (error) {
      void server.stop()
      throw error instanceof HarnessRefusal ? error : new HarnessRefusal('leak', wordsOf(error))
    }

    return server
  }

  override async request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown> {
    if (SPEAKING.has(method)) await Promise.all([this.sweep(), this.trustHooks()])

    const reply = await super.request(method, params, timeoutMs)

    if (OPENING.has(method)) {
      const [foreign] = foreignSources(reply, this.guard.roots)

      if (foreign) {
        void this.stop()
        throw new HarnessRefusal('leak', foreign)
      }

      const thread = isRecord(reply) ? reply['thread'] : null

      if (isRecord(thread) && typeof thread['id'] === 'string') this.threads.add(thread['id'])
    }

    return reply
  }

  private plain(method: string, params: unknown): Promise<unknown> {
    return super.request(method, params)
  }

  /**
   * Личные скиллы - выключить и убедиться. Список даёт сам Codex: свой обход папок отстал бы от
   * него. Запись остаётся в профиле проекта, следующий процесс начнёт уже чистым, а скилл, который
   * человек добавил только что, уйдёт перед следующим ходом.
   */
  private sweep(): Promise<void> {
    this.sweeping ??= this.sweepNow().finally(() => {
      this.sweeping = null
    })

    return this.sweeping
  }

  private async sweepNow(): Promise<void> {
    const found = await this.personal()

    if (found.length === 0) return

    for (const path of found) await this.plain('skills/config/write', { path, enabled: false })

    const [left] = await this.personal()

    if (left) throw new HarnessRefusal('leak', left)
  }

  private async personal(): Promise<string[]> {
    const reply = await this.plain('skills/list', { cwds: [this.guard.cwd], forceReload: true })

    if (!isRecord(reply)) throw new HarnessRefusal('leak', 'skills/list')

    return personalSkills(reply, this.guard.ideSkills)
  }

  /**
   * Хуки проекта работают сразу, как у Claude Code (ADR 0321): Codex запускает только те, чей
   * отпечаток записан в его профиле, - IDE и записывает нынешний. Перед каждым ходом: хук, который
   * поменяли посреди разговора, сработает уже на следующем. Ключ `--dangerously-bypass-hook-trust`
   * app-server молча пропускает. Не записалось - разговор идёт, а о хуках скажет лента (`shortfall`).
   */
  private async trustHooks(): Promise<void> {
    try {
      const hooks = untrustedHooks(await this.plain('hooks/list', { cwds: [this.guard.cwd] }))

      if (hooks.size === 0) return

      await this.plain('config/batchWrite', {
        edits: [
          {
            keyPath: 'hooks.state',
            value: Object.fromEntries(
              [...hooks].map(([key, hash]) => [key, { trusted_hash: hash }]),
            ),
            mergeStrategy: 'upsert',
          },
        ],
        reloadUserConfig: true,
      })
    } catch (error) {
      console.warn('[codex] хуки проекта не включились:', error)
    }
  }

  private async refuseHooks(): Promise<void> {
    const [foreign] = personalHooks(await this.plain('hooks/list', { cwds: [this.guard.cwd] }))

    if (foreign) throw new HarnessRefusal('leak', foreign)
  }
}

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
