import { rm } from 'node:fs/promises'
import { join } from 'node:path'

import type { AccountUsage } from '@shared/account-usage'

import type { ClaudeCli } from '../cli/cli-locator'
import type { CliMessage } from '../cli/cli-messages'
import type { CliProcess } from '../cli/cli-process'
import type { LimitHit } from './usage-hits'
import { nextHits, sameHits, withHits, limitVerdicts } from './usage-hits'
import { parseUsage } from './usage-parse'
import type { UsageAnswer } from './usage-probe'
import { probeUsage } from './usage-probe'
import { USAGE_DIR, LIVE_GAP_MS, PROBE_GAP_MS, DEFAULT_USAGE_NAME } from './usage.constants'

export type UsageDeps = {
  cli: () => Promise<ClaudeCli | null>
  /** Хранилище входа аккаунта: null - обычный вход, undefined - такого аккаунта нет. */
  drawerOf: (accountId: string) => string | null | undefined
  /** Живой процесс разговора на этом аккаунте. */
  liveProcess: (accountId: string) => CliProcess | null
  /** Папка аккаунтов: внутри неё - конфиги вопросов о расходе. */
  dir: string
  onChange: () => void
}

/**
 * Лимиты подписки по аккаунтам. Источники - по свежести и цене: живой разговор после
 * хода (CLI знает расход своего аккаунта из заголовков ответов модели), иначе свой
 * процесс CLI в постоянной папке конфига аккаунта (usage-probe.ts). Каждый аккаунт
 * спрашивается не чаще своего шага: сервер отбивает частые вопросы. Из двух ответов
 * остаётся снятый позже - отставший не опускает и не поднимает цифры. Окно, в которое CLI
 * упёрся (отказ лимита), - полное до сброса, какие бы цифры ни пришли (usage-hits.ts).
 */
export class UsageService {
  private readonly usage = new Map<string, AccountUsage>()
  private readonly askedAt = new Map<string, number>()
  private readonly asking = new Map<string, Promise<void>>()
  /**
   * Процессы, которые уже сделали ход, и когда процесс последний раз слышал ответ модели. Только
   * им верим без снимка сервера: до хода у процесса нет своих заголовков, и подставленный ответ
   * взялся бы из общего кэша - а там цифры того аккаунта, чей процесс писал его последним.
   * Подставленный ответ - цифры заголовков на тот момент, а не на момент вопроса: сервер отбивает
   * частые вопросы, и CLI минутами отвечает тем, что слышал в последнем ходе.
   */
  private readonly heardAt = new WeakMap<CliProcess, number>()
  /** Окна, в которые CLI упёрся, по аккаунтам: в памяти, как и отказы лимита у панели. */
  private readonly hits = new Map<string, Map<string, LimitHit>>()

  constructor(private readonly deps: UsageDeps) {}

  get view(): Record<string, AccountUsage> {
    const now = Date.now()
    const ids = new Set([...this.usage.keys(), ...this.hits.keys()])

    return Object.fromEntries(
      [...ids].flatMap((id) => {
        const usage = withHits(this.usage.get(id), this.hits.get(id), now)

        return usage ? [[id, usage] as const] : []
      }),
    )
  }

  /**
   * Строка CLI о лимите (`rate_limit_event`): отказ по окну делает его полным до сброса, «можно» -
   * снимает. Слово самого ограничителя, а не цифры заголовков: они при отказе бывают ниже 100%.
   */
  noteLimitEvent(accountId: string, message: CliMessage): void {
    const known = this.hits.get(accountId) ?? new Map<string, LimitHit>()
    const next = nextHits(known, limitVerdicts(message), Date.now())

    if (next.size > 0) this.hits.set(accountId, next)
    else this.hits.delete(accountId)

    if (!sameHits(known, next)) this.deps.onChange()
  }

  /** Освежить цифры аккаунтов: каждый - не чаще своего шага; ждёт ответов. */
  async refresh(accountIds: readonly string[]): Promise<void> {
    await Promise.all(accountIds.map((id) => this.refreshOne(id)))
  }

  /** Ход кончился или CLI сказал о лимите: его процесс знает расход своего аккаунта. */
  fromProcess(accountId: string, process: CliProcess): void {
    this.heardAt.set(process, Date.now())
    void this.ask(accountId, LIVE_GAP_MS, () => this.askProcess(process))
  }

  /** Аккаунт забыт: цифры и папка его вопросов - тоже. */
  async forget(accountId: string): Promise<void> {
    this.usage.delete(accountId)
    this.hits.delete(accountId)
    this.askedAt.delete(accountId)
    this.deps.onChange()
    await rm(this.configDir(accountId), { recursive: true, force: true })
  }

  private refreshOne(accountId: string): Promise<void> {
    const live = this.deps.liveProcess(accountId)

    if (live && this.heardAt.has(live)) {
      return this.ask(accountId, LIVE_GAP_MS, () => this.askProcess(live))
    }

    const drawer = this.deps.drawerOf(accountId)

    if (drawer === undefined) return Promise.resolve()

    return this.ask(accountId, PROBE_GAP_MS, async () => {
      const cli = await this.deps.cli()

      return cli ? probeUsage(cli, drawer, this.configDir(accountId)) : null
    })
  }

  /** Один вопрос на аккаунт за раз и не чаще gap; ответ - в цифры аккаунта. */
  private ask(
    accountId: string,
    gap: number,
    run: () => Promise<UsageAnswer | null>,
  ): Promise<void> {
    const running = this.asking.get(accountId)

    if (running) return running
    if (Date.now() - (this.askedAt.get(accountId) ?? 0) < gap) return Promise.resolve()

    this.askedAt.set(accountId, Date.now())

    const task = run()
      .then((answer) => {
        if (answer) this.accept(accountId, answer)
      })
      .catch((error: unknown) => console.warn('[claude] расход не узнали:', error))
      .finally(() => this.asking.delete(accountId))

    this.asking.set(accountId, task)

    return task
  }

  /**
   * Расход у живого процесса. Ответ сервера снят в момент вопроса; подставленный - на момент, когда
   * процесс последний раз слышал ответ модели: иначе старые цифры заголовков перекрывали бы
   * свежий ответ сервера (так 93% стояли поверх 100% после отказа лимита).
   */
  private async askProcess(process: CliProcess): Promise<UsageAnswer | null> {
    const askedAt = Date.now()
    const parsed = parseUsage(await process.control({ subtype: 'get_usage' }).catch(() => null))

    if (!parsed) return null

    return { parsed, fetchedAt: parsed.fromServer ? askedAt : (this.heardAt.get(process) ?? 0) }
  }

  private accept(accountId: string, { parsed, fetchedAt }: UsageAnswer) {
    const known = this.usage.get(accountId)
    // Отставший ответ не перекрывает свежий; подставленный того же мига - тоже: сервер точнее.
    const stale =
      known &&
      (known.fetchedAt > fetchedAt || (known.fetchedAt === fetchedAt && !parsed.fromServer))

    if (stale) return

    this.usage.set(accountId, { windows: parsed.windows, extra: parsed.extra, fetchedAt })
    this.deps.onChange()
  }

  private configDir(accountId: string) {
    return join(this.deps.dir, USAGE_DIR, accountId || DEFAULT_USAGE_NAME)
  }
}
