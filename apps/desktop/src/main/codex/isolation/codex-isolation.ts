import { stat } from 'node:fs/promises'

import type { CodexHookView } from '@shared/project-harness'
import { isRecord } from '@shared/records'

import { CODEX_CLIENT } from '../codex.constants'
import type { AppServerEvents } from '../app-server/app-server-process'
import { AppServerProcess } from '../app-server/app-server-process'
import type { CodexCli } from '../cli/codex-locator'
import type { ConnectorOptions } from '../conversation/codex-connectors'
import { connectorArgs, readUserServers, GATEWAY_TOKEN_ENV } from '../conversation/codex-connectors'
import type { ChildSpec } from '../../process/line-transport'
import { guardHarnessFile } from '../../project-harness/harness-file'
import { HarnessRefusal } from '../../project-harness/harness-refusal'
import type { HarnessRuntime } from '../../project-harness/harness-runtime'
import type { HarnessPolicy } from '../../project-harness/project-harness'
import { ideSkillsDir } from '../../skills/ide-skill'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import { bothPaths, projectHooks } from './codex-audit'
import { codexProfile, sharedCodexHome } from './codex-profile'
import type { CodexTokens } from './codex-tokens'
import { IsolatedCodexServer } from './isolated-server'
import { RolloutCleaner } from './rollout-clean'
import type { SignInCatalogs } from './sign-in-catalogs'

/** Предел проектных инструкций Codex, если проект не назвал свой. */
const DOC_MAX_BYTES = 32 * 1024

export type IsolatedCodexRequest = {
  policy: HarnessPolicy
  cwd: string
  accountId: string
  connectors: GatewayLaunch | null
  connectorOptions?: ConnectorOptions | undefined
  /** Флаги своей работы: веб, без встроенных инструментов. */
  args?: readonly string[] | undefined
  /** Поток, который процесс продолжит или ответвит; новый - null. */
  threadId?: string | null | undefined
  events: AppServerEvents
}

export type CodexIsolationHost = {
  /** Codex с окружением оболочки входа - без папки аккаунта; Codex нет - null. */
  cli: () => Promise<CodexCli | null>
  tokens: CodexTokens
  /** Потоки субагентов: модель может позвать прежнего, и он вернулся бы со своими указаниями. */
  children: (threadId: string, projectPath: string) => Promise<string[]>
  version: string
  /** Процессы, которые отдают вход других аккаунтов: живут, пока жива панель. */
  signIns?: Pick<SignInCatalogs, 'reset' | 'dispose'> | undefined
}

/** Что из проектного Codex не взял - об этом говорит лента разговора. */
export type CodexShortfall = {
  /** Инструкции длиннее предела: сколько байт есть и сколько прочтено; влезли - null. */
  instructions: { bytes: number; limit: number } | null
  /** Хуки проекта, которые человек ещё не одобрил: Codex их не запускает. */
  waitingHooks: number
}

const sizeOf = (path: string): Promise<number> =>
  stat(path).then(
    (info) => info.size,
    () => 0,
  )

/**
 * Codex в проекте «только проектный харнес» (ADR 0319): один вход на вкладки, прогоны и служебные
 * вопросы. Профиль, вход от IDE, очищенный журнал, проверка - и только потом процесс.
 */
export class CodexIsolation {
  private readonly cleaner: RolloutCleaner

  constructor(
    private readonly runtime: HarnessRuntime,
    private readonly host: CodexIsolationHost,
  ) {
    this.cleaner = new RolloutCleaner(runtime.book)
  }

  /** Вход сменился или IDE закрывается - процессам, которые отдавали входы. */
  reset(): void {
    this.host.signIns?.reset()
  }

  async dispose(): Promise<void> {
    await this.host.signIns?.dispose()
  }

  policyOf(path: string): HarnessPolicy | null {
    return this.runtime.harness.policyOf(path)
  }

  isIsolated(path: string): boolean {
    return this.runtime.harness.isIsolated(path)
  }

  async open(request: IsolatedCodexRequest): Promise<AppServerProcess> {
    const { policy, cwd, accountId, connectors, threadId, events } = request
    const { dataDir } = this.runtime
    const cli = await this.host.cli()

    if (!cli) throw new Error('Codex is not installed.')

    // git мог вернуть файлу обычные права: пометка «только чтение» - на каждом запуске.
    await guardHarnessFile(policy.root, cwd)

    const shared = sharedCodexHome(cli.env)
    const profile = await codexProfile({ policy, cwd, dataDir, env: cli.env })
    // Личных серверов в чистом профиле нет; не ответил - считать, что нет, нельзя.
    const servers = await readUserServers({ binary: cli.binary, env: profile.env })

    if (!servers) throw new HarnessRefusal('mcp')

    if (threadId) {
      const children = await this.host.children(threadId, cwd).catch(() => [])

      await this.cleaner.before(shared, [threadId, ...children])
    }

    let opened: IsolatedCodexServer | null = null

    opened = await IsolatedCodexServer.open(
      {
        binary: cli.binary,
        args: [
          ...profile.args,
          ...connectorArgs(connectors?.servers ?? [], servers, request.connectorOptions),
          ...(request.args ?? []),
        ],
        cwd,
        env: {
          ...profile.env,
          ...(connectors && { [GATEWAY_TOKEN_ENV]: connectors.token }),
        },
        client: { ...CODEX_CLIENT, version: this.host.version },
      },
      {
        ...events,
        onExit: (code, stderrTail) => {
          // Умер, не поднявшись, - потоков за ним нет.
          void this.cleaner.after(shared, [...(opened?.threads ?? [])]).catch(() => undefined)
          events.onExit(code, stderrTail)
        },
      },
      {
        cwd,
        roots: [...(await bothPaths(cwd)), ...(await bothPaths(policy.root))],
        ideSkills: await bothPaths(ideSkillsDir(dataDir)),
        signIn: (isRefresh) => this.host.tokens.signIn(accountId, isRefresh),
      },
    )

    return opened
  }

  /** Чего проектного Codex не взял: предел инструкций и неодобренные хуки. */
  async shortfall(server: AppServerProcess, cwd: string, opened: unknown): Promise<CodexShortfall> {
    const [config, hooks] = await Promise.all([
      server.request('config/read', { cwd }).catch(() => null),
      server.request('hooks/list', { cwds: [cwd] }).catch(() => null),
    ])
    const sources = isRecord(opened) ? opened['instructionSources'] : null
    const paths = Array.isArray(sources) ? sources.filter((one) => typeof one === 'string') : []
    const sizes = await Promise.all(paths.map(sizeOf))
    const bytes = sizes.reduce((sum, size) => sum + size, 0)
    const limit = docLimitOf(config)

    return {
      instructions: bytes > limit ? { bytes, limit } : null,
      waitingHooks: projectHooks(hooks).filter((hook) => hook.state !== 'approved').length,
    }
  }

  /** Хуки Codex проекта глазами чистого профиля - виду Harness; Codex нет или молчит - null. */
  async hooks(policy: HarnessPolicy): Promise<CodexHookView[] | null> {
    const cli = await this.host.cli()

    if (!cli) return null

    const { root } = policy
    const profile = await codexProfile({
      policy,
      cwd: root,
      dataDir: this.runtime.dataDir,
      env: cli.env,
    })

    return listHooks(
      { binary: cli.binary, args: profile.args, cwd: root, env: profile.env },
      this.host.version,
      root,
    )
  }
}

/** Один вопрос процессу без разговора: вход ему не нужен. */
const listHooks = async (
  spawn: ChildSpec,
  version: string,
  cwd: string,
): Promise<CodexHookView[] | null> => {
  const server: AppServerProcess = new AppServerProcess(
    { ...spawn, client: { ...CODEX_CLIENT, version } },
    {
      onNotification: () => undefined,
      onServerRequest: (id) => server.respondError(id, -32_601, 'No questions here'),
      onExit: () => undefined,
    },
  )

  try {
    return projectHooks(await server.request('hooks/list', { cwds: [cwd] }))
  } catch (error) {
    console.warn('[codex] хуки проекта не прочитались:', error)

    return null
  } finally {
    void server.stop()
  }
}

const docLimitOf = (reply: unknown): number => {
  const config = isRecord(reply) ? reply['config'] : null
  const limit = isRecord(config) ? config['project_doc_max_bytes'] : null

  return typeof limit === 'number' ? limit : DOC_MAX_BYTES
}
