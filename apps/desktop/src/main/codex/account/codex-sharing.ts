import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { isRecord } from '@shared/records'
import { sharedKeyIdOf } from '@shared/shared-account'

import type { CodexCli } from '../cli/codex-locator'
import { locateCodexCli } from '../cli/codex-locator'
import type { LineTransport } from '../../process/line-transport'
import { journalBookOf } from '../../sharing/guest/journal-book'
import { SharedAccounts } from '../../sharing/guest/shared-accounts'
import type { CodexPlace } from '../../sharing/guest/shared-codex'
import { openSharedCodex } from '../../sharing/guest/shared-codex'
import type { GuestHarness } from '../../sharing/harness/guest-harness'
import { guestHarness } from '../../sharing/harness/guest-harness'
import type { CodexAccounts } from './codex-accounts'

/** Общие аккаунты панели Codex (ADR 0309): агент у хозяина чужого и вход своего, которым делятся. */
export class CodexSharing {
  readonly accounts = new SharedAccounts('codex')
  private seen = ''
  /** Какой длины журнал местный Codex уже разобрал. */
  private readonly read = new Map<string, number>()
  private readonly reading = new Map<string, Promise<void>>()

  /** settle - столу аккаунтов: ключ, на котором шла работа, могли убрать; refresh - каталог заново. */
  constructor(
    private readonly own: CodexAccounts,
    private readonly settle: () => Promise<void>,
    private readonly refresh: () => Promise<void>,
    /** Папка данных IDE: в ней харнес, который ставит IDE. */
    private readonly dataDir: string,
  ) {}

  /** Чаты сейчас на чужом аккаунте. */
  get isCurrent(): boolean {
    return sharedKeyIdOf(this.own.current) !== null
  }

  /** Аккаунт свой - null: процесс поднимается здесь. place null - процессу-каталогу руки не нужны. */
  agent(place: CodexPlace | null): Promise<LineTransport> | null {
    const { current } = this.own

    if (sharedKeyIdOf(current) === null) return null

    return openSharedCodex({
      openAgent: (request, ports) => this.accounts.open(current, request, ports),
      place,
      key: sharedKeyIdOf(current) ?? '',
      book: journalBookOf(this.dataDir),
    })
  }

  /**
   * Харнес этого компьютера для агента у хозяина; аккаунт свой - null. Инструкции проекта Codex
   * читает у гостя сам, исполнителем.
   */
  harness(projectPath: string): Promise<GuestHarness> | null {
    return !this.isCurrent
      ? null
      : guestHarness(this.dataDir, 'codex', projectPath, (item) => item.level === 'project')
  }

  /**
   * Журнал потока дописан с чужого аккаунта, и местный Codex новых строк ещё не читал: разобрать - одним
   * делом для всех, кто спросил разом. Не вышло - попробует следующий.
   */
  async catchUp(threadId: string, index: (threadId: string) => Promise<boolean>): Promise<void> {
    const size = await journalBookOf(this.dataDir).sizeOf(threadId)

    if (size === null || this.read.get(threadId) === size) return

    const known = this.reading.get(threadId)

    if (known) return known

    const reading = index(threadId)
      .then((isRead) => void (isRead && this.read.set(threadId, size)))
      .finally(() => this.reading.delete(threadId))

    this.reading.set(threadId, reading)

    return reading
  }

  /** Чужие аккаунты поменялись; хозяин того, что в работе, вышел на связь - модели и лимиты заново. */
  async changed(): Promise<void> {
    await this.settle()

    const { current } = this.own
    const state = this.accounts.rows.find((row) => row.id === current)?.shared?.state ?? ''

    if (state === this.seen) return

    this.seen = state
    if (state === 'online') await this.refresh()
  }

  /** Кто вошёл в аккаунт: номер аккаунта OpenAI из файла входа; по ключу API - его отпечаток. */
  async whoIs(accountId: string): Promise<string> {
    const shared = await this.toShare(accountId)

    try {
      const auth: unknown = shared && JSON.parse(await readFile(shared.authFile, 'utf8'))
      const tokens = isRecord(auth) && isRecord(auth['tokens']) ? auth['tokens'] : {}
      const { account_id: id } = tokens
      const key = isRecord(auth) ? auth['OPENAI_API_KEY'] : null

      if (typeof id === 'string' && id) return id

      return typeof key === 'string' && key ? createHash('sha256').update(key).digest('hex') : ''
    } catch {
      return ''
    }
  }

  /** Codex аккаунта, которым здесь делятся: программа и файл входа; аккаунта нет - null. */
  async toShare(accountId: string): Promise<{ cli: CodexCli; authFile: string } | null> {
    const cli = this.own.find(accountId) ? await locateCodexCli() : null

    return cli && { cli, authFile: this.own.authFileOf(accountId, cli.env) }
  }
}
