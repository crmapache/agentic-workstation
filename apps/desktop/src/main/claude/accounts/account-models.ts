import type { PanelPrefs } from '@shared/panel-prefs'

import type { ClaudeCli } from '../cli/cli-locator'
import type { CliMessage } from '../cli/cli-messages'
import { askCli } from '../cli/cli-probe'
import { claudeOf } from '../conversation/claude-conversation'
import { modelsFromReply } from '../conversation/cli-replies'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { AccountCatalogs } from './account-catalogs'
import { environmentFor } from './account-env'
import type { AccountService } from './account-service'
import { clampModel } from './model-catalog'

/** Сколько переезд на аккаунт ждёт его каталог моделей. */
const SWITCH_CATALOG_MS = 3000

/** Что модели аккаунтов берут у панели. */
export type AccountModelsHost = {
  accounts: () => AccountService
  cli: () => Promise<ClaudeCli | null>
  prefs: () => PanelPrefs
  /** Чем аккаунт оставили (account-choices.ts): запасная модель, если просимую он не может. */
  choiceOf: (accountId: string) => string | null | undefined
}

/**
 * Модель разговора и аккаунт, на котором он поднимается (как StartingChoice.clamp в ACC):
 * каталоги аккаунтов в памяти и прижатие модели до подъёма процесса. Каталог спрашивается
 * у живого процесса аккаунта (его init), при обновлении аккаунтов (окно и телефон) и перед
 * переездом на аккаунт - в общем конфиге, как спросил бы разговор: свои модели шлюза из
 * настроек человека там видны.
 */
export class AccountModels {
  private readonly catalogs = new AccountCatalogs()

  constructor(private readonly host: AccountModelsHost) {}

  /**
   * Процесс вкладки вот-вот поднимется на аккаунте: модель, которую аккаунт не может, -
   * заменяется до подъёма, и вкладка показывает ту, что правда получилась.
   */
  launching(runtime: ConversationRuntime, accountId: string): void {
    const { customModels, newTabModel } = this.host.prefs()
    const { model } = runtime.meta
    const next = clampModel(model, (name) => this.catalogs.canRun(accountId, name, customModels), [
      this.host.choiceOf(accountId),
      newTabModel,
    ])

    if (next !== model) runtime.update({ model: next })
  }

  /** Живая строка процесса: на первом init аккаунта - спросить его каталог у самого процесса. */
  heard(runtime: ConversationRuntime, message: CliMessage): void {
    const { accountId } = runtime
    const { process } = claudeOf(runtime)
    const isInit = message.type === 'system' && message.subtype === 'init' && !message['task_id']

    if (!isInit || !process) return

    void this.catalogs.learn(accountId, async () =>
      modelsFromReply(await process.control({ subtype: 'list_models' })),
    )
  }

  /**
   * Каталог одного вошедшего аккаунта, если его ещё нет: в общем конфиге его хранилища, как
   * спросил бы разговор. Раз на аккаунт, пока он помнится.
   */
  async learn(accountId: string): Promise<void> {
    const cli = await this.host.cli()
    const accounts = this.host.accounts()
    const row = accounts.view.accounts.find((one) => one.id === accountId)
    const drawer = accounts.drawerFor(accountId)

    if (!cli || row?.signedIn !== true || drawer === undefined) return

    const env = environmentFor(cli.env, drawer)

    await this.catalogs.learn(accountId, async () =>
      modelsFromReply(await askCli({ ...cli, env }, { subtype: 'list_models' })),
    )
  }

  /** Каталоги всех вошедших (обновление аккаунтов окна и телефона): по одному, раз на аккаунт. */
  async learnAll(): Promise<void> {
    for (const row of this.host.accounts().view.accounts) await this.learn(row.id)
  }

  /**
   * Аккаунт вот-вот станет текущим (выбор, выход на соседний): его каталог - до переезда
   * вкладок, иначе процесс поднимется на модели, которой у аккаунта нет, и упадёт на первом
   * сообщении. Ждать - не дольше потолка: переезд без каталога лучше переезда, который висит.
   */
  async learnBeforeSwitch(accountId: string): Promise<void> {
    await Promise.race([
      // Не узнали каталог (CLI не нашёлся, проба упала) - переезд всё равно идёт.
      this.learn(accountId).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, SWITCH_CATALOG_MS).unref()),
    ])
  }

  /** Вход аккаунта заменён или аккаунт забыт: его прежний каталог больше не ответ. */
  forget(accountId: string): void {
    this.catalogs.forget(accountId)
  }
}
