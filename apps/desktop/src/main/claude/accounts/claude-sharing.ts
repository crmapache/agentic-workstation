import { join } from 'node:path'

import { sharedKeyIdOf } from '@shared/shared-account'

import type { ClaudeCli } from '../cli/cli-locator'
import { transcriptDirs } from '../history/transcript-paths'
import type { LineTransport } from '../../process/line-transport'
import { loginShellEnv } from '../../process/shell-env'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { releasedBriefing } from '../../agents/history/released-runs'
import { journalBookOf } from '../../sharing/guest/journal-book'
import type { SharedAccounts } from '../../sharing/guest/shared-accounts'
import { openSharedClaude } from '../../sharing/guest/shared-claude'
import type { HandsDesk } from '../../sharing/hands/hands-desk'
import { guestHarness } from '../../sharing/harness/guest-harness'
import { GuestHooks } from '../../sharing/harness/guest-hooks'
import type { AccountService } from './account-service'
import { accountKey, probeIdentity } from './identity-probe'

/** Сколько верить ответу, кто в аккаунте: перевойти могли и в терминале. */
const OWNER_MS = 5 * 60_000

/** Процесс у хозяина чужого аккаунта и чем прибрать за ним здесь. */
export type RemoteClaude = { lines: LineTransport; release: () => void }

/** Общие аккаунты панели Claude (ADR 0309): агент у хозяина чужого и вход своего, которым делятся. */
export class ClaudeSharing {
  /** Руки разговоров; ставит запуск службы общих аккаунтов. */
  desk: HandsDesk | null = null
  private known = ''
  private readonly owners = new Map<string, { at: number; who: Promise<string> }>()

  constructor(
    private readonly accounts: AccountService,
    private readonly cli: () => Promise<ClaudeCli | null>,
    private readonly changedView: () => void,
  ) {}

  get shared(): SharedAccounts {
    return this.accounts.shared
  }

  /** Аккаунт в работе свой - null: процесс поднимается здесь. */
  remote(runtime: ConversationRuntime, contextWindow: number | null): Promise<RemoteClaude> | null {
    const { current } = this.accounts

    return sharedKeyIdOf(current) === null ? null : this.open(runtime, current, contextWindow)
  }

  /** Чужие ключи поменялись; убрали тот, что в работе, - работа на обычный вход. */
  changed(): void {
    const { current } = this.accounts

    if (sharedKeyIdOf(current) !== null && !this.shared.has(current)) this.accounts.select('')

    const view = JSON.stringify(this.shared.rows)

    if (view === this.known) return

    this.known = view
    this.changedView()
  }

  /**
   * Кто вошёл в аккаунт - со слов самого входа (identity-probe). Проба поднимает процесс CLI, поэтому
   * ответ живёт несколько минут; не ответил - пусто: сбой пробы чат гостю не рвёт.
   */
  whoIs(accountId: string): Promise<string> {
    const known = this.owners.get(accountId)

    if (known && Date.now() - known.at < OWNER_MS) return known.who

    const who = this.probe(accountId).catch(() => '')

    this.owners.set(accountId, { at: Date.now(), who })
    // Не ответил - спросить в следующий раз сразу, а не через несколько минут.
    void who.then((answer) => !answer && this.owners.delete(accountId))

    return who
  }

  private async probe(accountId: string): Promise<string> {
    const shared = await this.toShare(accountId)
    const who =
      shared && (await probeIdentity(shared.cli, shared.drawer || null, this.accounts.dir))

    return who ? accountKey(who.email, who.orgUuid) : ''
  }

  /** Claude Code и хранилище аккаунта, которым здесь делятся; аккаунта нет - null. */
  async toShare(accountId: string): Promise<{ cli: ClaudeCli; drawer: string } | null> {
    const drawer = this.accounts.drawerFor(accountId)
    const cli = drawer === undefined ? null : await this.cli()

    return cli && { cli, drawer: drawer ?? '' }
  }

  private async open(
    runtime: ConversationRuntime,
    accountId: string,
    contextWindow: number | null,
  ): Promise<RemoteClaude> {
    const { meta } = runtime

    if (!this.desk) throw new Error('Shared accounts are not ready yet.')

    const mode = () => runtime.meta.permissionMode
    const harness = await guestHarness(this.desk.dataDir, 'claude', meta.projectPath)
    const [folder = ''] = await transcriptDirs(meta.projectPath)
    const hooks = new GuestHooks(harness.hooks, {
      projectPath: meta.projectPath,
      mode,
      env: loginShellEnv,
      session: () => ({
        id: runtime.meta.sessionId,
        transcript: join(folder, `${runtime.meta.sessionId}.jsonl`),
      }),
    })
    const { hands, launch, release } = await this.desk.take({
      conversationId: meta.id,
      projectPath: meta.projectPath,
      mode,
      harness,
      hooks,
    })

    launch.own({
      conversationId: meta.id,
      workDir: meta.projectPath,
      provider: 'claude',
      guard: hooks.guarding(hands.gate.guard),
    })
    runtime.attachConnectors(launch)

    try {
      const lines = await openSharedClaude({
        openAgent: (request, ports) => this.shared.open(accountId, request, ports),
        key: sharedKeyIdOf(accountId) ?? '',
        book: journalBookOf(this.desk.dataDir),
        projectPath: meta.projectPath,
        sessionId: meta.sessionId,
        fork: meta.fork,
        model: meta.model,
        effort: meta.effort,
        mode,
        contextWindow,
        connectors: launch,
        hands,
        harness,
        hooks,
        extraBriefing: releasedBriefing(meta.sessionId),
      })

      return { lines, release }
    } catch (error) {
      release()
      throw error
    }
  }
}
