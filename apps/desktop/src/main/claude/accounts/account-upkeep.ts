import { rm, mkdtemp } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import type { AccountCapability } from '@shared/panel-extras'

import type { ClaudeCli } from '../cli/cli-locator'
import { environmentFor } from './account-env'
import type { AccountService } from './account-service'
import type { StoredAccount } from './account-store'
import { twinMerges, whoseLogin } from './account-twins'
import type { AuthStatus } from './auth-status'
import { authStatus } from './auth-status'
import type { AccountIdentity } from './identity-probe'
import { probeIdentity } from './identity-probe'
import { isolationVerdict } from './isolation-proof'
import { loginStamp } from './login-stamp'

/** Как часто экран аккаунтов перепроверяет пробу и дубли: каждая - процессы CLI. */
const UPKEEP_MS = 10 * 60 * 1000

export type UpkeepDeps = {
  accounts: () => AccountService
  cli: () => Promise<ClaudeCli | null>
  /** Папка хранилищ: там же одноразовые папки проб. */
  dir: () => string
  /** Сменить аккаунт, не прерывая ход: та же подписка под другой строкой. */
  gently: (change: () => Promise<void> | void) => Promise<void>
  onChange: () => void
}

/** Вход аккаунта name подменили входом email: чаты на нём встали. */
export type ReplacedLogin = { name: string; email: string }

/**
 * Фоновая забота об аккаунтах, пока открыт их экран (круг AccountDesk в ACC): проба, умеет
 * ли CLI держать два входа порознь (и почему нет), затем строки сверяются со своими хранилищами, и
 * дубли склеиваются - по свежим ответам самих хранилищ. Сначала сверка: пару, которую она оставит,
 * склейка видит в том же круге. Не чаще раза в десять минут: каждый ответ - процесс CLI.
 *
 * Отдельно, раз в минуту и без экрана, - не подменили ли вход под строкой (watch, ADR 0318).
 */
export class AccountUpkeep {
  capability: AccountCapability = 'unknown'
  private lastRun = 0
  private running = false
  private watching = false
  /** Хранилища, которые не ответили: при какой отметке и когда спрашивали. */
  private readonly silent = new Map<string, { stamp: string; at: number }>()
  /** Подмены, о которых ещё некому сказать: уведомления поднимаются позже аккаунтов. */
  private readonly untold: ReplacedLogin[] = []
  private tell: ((replaced: ReplacedLogin) => void) | null = null

  constructor(private readonly deps: UpkeepDeps) {}

  async run(force = false): Promise<void> {
    if (this.running || (!force && Date.now() - this.lastRun < UPKEEP_MS)) return

    const cli = await this.deps.cli()

    if (!cli) return

    this.running = true
    this.lastRun = Date.now()

    try {
      this.capability = await this.probe(cli)
      this.deps.onChange()

      if (this.deps.accounts().view.signingIn === null) await this.tidy(cli)
    } catch (error) {
      console.warn('[claude] проба аккаунтов не прошла:', error)
    } finally {
      this.running = false
    }
  }

  /** Кому говорить о подмене входа - и о той, что нашлась раньше. */
  onReplaced(tell: (replaced: ReplacedLogin) => void): void {
    this.tell = tell
    for (const replaced of this.untold.splice(0)) tell(replaced)
  }

  /**
   * Не сменился ли вход под строками: отметка входа - у системы, без процесса CLI, и только новая
   * отметка спрашивается, чья она. Подмена стоила бы денег чужого счёта до следующего открытия
   * экрана аккаунтов, а там строка ещё и молча получала новое имя.
   */
  async watch(): Promise<void> {
    if (this.watching || this.deps.accounts().view.signingIn !== null) return

    this.watching = true

    try {
      for (const record of this.deps.accounts().records()) await this.inspect(record)
    } catch (error) {
      console.warn('[claude] проверка входов аккаунтов не прошла:', error)
    } finally {
      this.watching = false
    }
  }

  private async inspect(record: StoredAccount) {
    const stamp = await loginStamp(record.drawer)
    const asked = this.silent.get(record.id)

    if (stamp === '' || stamp === record.seal) return
    if (asked?.stamp === stamp && Date.now() - asked.at < UPKEEP_MS) return

    const cli = await this.deps.cli()
    const who = cli && (await probeIdentity(cli, record.drawer, this.deps.dir()))

    if (who) await this.settle(record.id, who, stamp)
    else this.silent.set(record.id, { stamp, at: Date.now() })
  }

  /** Сверить строку с тем, кто в её хранилище: отметить, дописать или развести с чужим. */
  private async settle(id: string, who: AccountIdentity, stamp: string) {
    const accounts = this.deps.accounts()
    const record = accounts.records().find((one) => one.id === id)

    if (!record) return

    const whose = whoseLogin(record, who)

    if (whose === 'stranger') {
      if (await accounts.part(id, who, stamp)) {
        const replaced = { name: record.alias || record.email, email: who.email }

        if (this.tell) this.tell(replaced)
        else this.untold.push(replaced)
      }

      return
    }

    if (whose === 'unfiled') await accounts.refile(id, who)

    accounts.seal(id, stamp)
  }

  /** CLI без хранилища, живой вход и заведомо пустое хранилище - и вердикт по ним. */
  private async probe(cli: ClaudeCli): Promise<AccountCapability> {
    const ask = (drawer: string | null) =>
      authStatus({ ...cli, env: environmentFor(cli.env, drawer) }, homedir())
    const plain = await ask(null)
    const reference = plain.loggedIn ? plain : await this.liveAdded(ask)
    const empty = await mkdtemp(join(this.deps.dir(), 'probe-'))

    try {
      return isolationVerdict(plain, reference, await ask(empty))
    } finally {
      await rm(empty, { recursive: true, force: true })
    }
  }

  /** Опора пробы, когда из обычного входа вышли: добавленный вход, который отвечает «вошёл». */
  private async liveAdded(ask: (drawer: string | null) => Promise<AuthStatus>) {
    const accounts = this.deps.accounts()
    const rows = accounts.view.accounts.filter((row) => row.id !== '' && row.signedIn === true)
    const ordered = [
      ...rows.filter((row) => row.id === accounts.current),
      ...rows.filter((row) => row.id !== accounts.current),
    ]

    for (const row of ordered) {
      const drawer = accounts.drawerFor(row.id)
      const status = drawer ? await ask(drawer) : null

      if (status?.loggedIn) return status
    }

    return null
  }

  /**
   * Каждое живое хранилище спрашивается, чей в нём вход (рукопожатием в одноразовом конфиге),
   * - и по этим ответам строки сверяются и склеиваются. Живость - ответ «вошёл» из
   * только что прошедшего обхода экрана (accounts.refresh); не ответившее не трогается.
   */
  private async tidy(cli: ClaudeCli) {
    const accounts = this.deps.accounts()
    const dir = this.deps.dir()
    const isLive = (id: string) =>
      accounts.view.accounts.find((row) => row.id === id)?.signedIn === true
    const defaultLive = isLive('')
    const defaultWho = defaultLive ? await probeIdentity(cli, null, dir) : null
    // Не ответил, хотя вошёл, - прежнее имя остаётся: «не сказал» - не «вышел».
    if (defaultWho || !defaultLive) accounts.noteDefaultIdentity(defaultWho)
    const held = new Map<string, AccountIdentity>()

    for (const record of accounts.records()) {
      if (!isLive(record.id)) continue

      // Отметка - до вопроса: вход, сменившийся за время ответа, увидит следующая минута.
      const stamp = await loginStamp(record.drawer)
      const who = await probeIdentity(cli, record.drawer, dir)

      if (!who) continue

      held.set(record.id, who)
      await this.settle(record.id, who, stamp)
    }

    const rows = accounts.records().map(({ id, addedAt, alias }) => ({
      id,
      who: held.get(id) ?? null,
      live: isLive(id),
      addedAt,
      alias,
    }))

    for (const merge of twinMerges(
      { who: defaultWho, live: defaultLive },
      rows,
      accounts.current,
    )) {
      if (merge.alias !== null) accounts.rename(merge.keep, merge.alias)

      await this.deps.gently(async () => {
        if (accounts.current === merge.drop) accounts.select(merge.keep)

        await accounts.forget(merge.drop)
      })
    }
  }
}
