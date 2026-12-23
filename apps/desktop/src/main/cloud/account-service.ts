import type { AccountMerge, AccountState, AccountOutcome } from '@shared/account'
import type { CloudState } from '@shared/cloud'
import { isRecord } from '@shared/records'

import type { AccountInfo } from '@agentic-workstation/cloud-protocol/account-api'
import { emailSchema } from '@agentic-workstation/cloud-protocol/account-api'
import type { SigningPair } from '@agentic-workstation/cloud-protocol/node-signer'

import type { JsonFile } from '../storage/json-file'
import type { MemberClient } from './account-client'
import { errorOf, AccountDesk } from './account-desk'
import type { AccountSignInOptions } from './account-sign-in'
import { AccountSignIn } from './account-sign-in'
import type { CloudConnection } from './cloud-service'
import { PairingHost } from './pairing-host'

/** Что об аккаунте лежит на диске: только почта - ключи в хранилище секретов. */
export type StoredAccount = { email: string | null }

export type AccountServiceOptions = AccountSignInOptions & {
  file: JsonFile<StoredAccount>
  member: (account: SigningPair, device: SigningPair) => MemberClient
  /** Системное окно: впустить ли компьютер с этим числом на экране. */
  confirmComputer: (name: string, number: string, signal: AbortSignal) => Promise<boolean>
  /** Системное окно: удалить ли аккаунт для всех компьютеров. */
  confirmDelete: (email: string) => Promise<boolean>
  onState: (state: AccountState) => void
}

const viewOf = (info: AccountInfo): Pick<AccountState, 'info'> => ({
  info: {
    computers: info.devices.map(({ key, name, platform, app, seenAt, isHere }) => ({
      key,
      name,
      platform,
      app,
      seenAt,
      isHere,
    })),
    olderSeenAt: info.olderSeenAt,
    space: info.usage,
  },
})

/**
 * Аккаунт IDE по почте (ADR 0276): вход ведёт AccountSignIn, здесь - жизнь аккаунта после него: этот
 * компьютер называет себя облаку, отвечает новым компьютерам, показывает список и место, выходит и
 * удаляет аккаунт. Без входа облако работает как прежде - ключом аккаунта без почты.
 */
export class AccountService {
  private readonly desk: AccountDesk
  private readonly entry: AccountSignIn
  private host: PairingHost | null = null
  private member: MemberClient | null = null

  private constructor(
    private readonly options: AccountServiceOptions,
    private email: string | null,
  ) {
    this.desk = new AccountDesk({ step: this.restStep(), loss: null, info: null }, options.onState)
    this.entry = new AccountSignIn(options, this.desk, {
      member: () => this.member,
      rest: () => this.restStep(),
      entered: async (info) => {
        await this.remember(info.email)
        this.desk.set({ step: this.restStep(), loss: null, ...viewOf(info) })
      },
    })
  }

  static async load(options: AccountServiceOptions): Promise<AccountService> {
    const raw = await options.file.read()
    const stored = emailSchema.safeParse(isRecord(raw) ? raw['email'] : null)
    const service = new AccountService(options, stored.success ? stored.data : null)

    options.cloud.follow({
      onConnect: (connection) => service.connected(connection),
      onPairing: (request) => {
        service.host?.handle(request).catch((error: unknown) => {
          console.warn('[account] ответ новому компьютеру не ушёл', error)
        })
      },
    })

    return service
  }

  state(): AccountState {
    return this.desk.state
  }

  sendCode(email: string): Promise<AccountOutcome> {
    return this.entry.sendCode(email)
  }

  checkCode(code: string): Promise<AccountOutcome> {
    return this.entry.checkCode(code)
  }

  useRecoveryKey(key: string): Promise<AccountOutcome> {
    return this.entry.useRecoveryKey(key)
  }

  merge(choice: AccountMerge, force?: boolean): Promise<AccountOutcome> {
    return this.entry.merge(choice, force)
  }

  cancel(): AccountState {
    return this.entry.cancel()
  }

  /** Облако встало навсегда: компьютер убрали, аккаунт удалён или ждёт входа по почте. */
  cloudChanged({ failure }: Pick<CloudState, 'failure'>) {
    const loss =
      failure === 'removed' || failure === 'unknown' || failure === 'deleted' ? failure : null

    this.desk.set({ loss, ...(loss && { info: null }) })
  }

  /** Свежий список компьютеров и место. */
  refresh(): Promise<AccountOutcome> {
    return this.ask((member) => member.info())
  }

  /** Убрать компьютер из списка; null - прежние версии IDE. */
  removeComputer(key: string | null): Promise<AccountOutcome> {
    return this.ask((member) => member.removeDevice(key))
  }

  /** Выйти: этот компьютер уходит из списка, синхронизация выключается, всё своё остаётся здесь. */
  async signOut(): Promise<AccountOutcome> {
    const own = this.options.cloud.connection?.device?.publicKey

    // Нет связи - выходим всё равно: из списка его уберут с другого компьютера.
    if (own) await this.member?.removeDevice(own).catch(() => undefined)

    await this.options.cloud.setEnabled(false)

    return this.left()
  }

  /** Удалить аккаунт для всех компьютеров; здесь всё остаётся, синхронизация выключается. */
  async deleteAccount(): Promise<AccountOutcome> {
    if (!this.member || !this.email) return this.desk.fail('offline')
    if (!(await this.options.confirmDelete(this.email))) return this.desk.fail('cancelled')

    try {
      await this.member.deleteAccount()
    } catch (error) {
      return this.desk.fail(errorOf(error))
    }

    await this.options.cloud.forgetAccount()

    return this.left()
  }

  close() {
    this.entry.drop()
    this.host?.stop()
  }

  private async left(): Promise<AccountOutcome> {
    await this.remember(null)
    this.desk.set({ step: this.restStep(), info: null, loss: null })

    return this.desk.done()
  }

  /** Облако поднялось с ключом (или погасло): назвать этот компьютер и слушать просьбы новых. */
  private connected(connection: CloudConnection | null) {
    this.host?.stop()
    this.host = null
    this.member = null

    if (!connection?.device) return

    const { account, device } = connection

    this.member = this.options.member(account, device)
    this.host = new PairingHost({
      account,
      device: device.publicKey,
      client: this.member,
      confirm: this.options.confirmComputer,
    })
    void this.ask((member) => member.hello(this.options.device()))
  }

  /** Запрос компьютера аккаунта: ответ - свежий вид. Отказ состояние не портит. */
  private async ask(run: (member: MemberClient) => Promise<AccountInfo>): Promise<AccountOutcome> {
    const { member } = this

    if (!member) return this.desk.fail('offline')

    try {
      const info = await run(member)

      // Пока шёл запрос, аккаунт сменился - ответ уже не о нём.
      if (this.member !== member) return this.desk.done()

      if (info.email !== this.email) await this.remember(info.email)

      this.desk.set({ ...(!this.entry.isActive && { step: this.restStep() }), ...viewOf(info) })

      return this.desk.done()
    } catch (error) {
      return this.desk.fail(errorOf(error))
    }
  }

  /** Шаг, на котором аккаунт стоит без начатого входа. */
  private restStep(): AccountState['step'] {
    return this.email ? { kind: 'signedIn', email: this.email } : { kind: 'signedOut' }
  }

  private async remember(email: string | null) {
    this.email = email
    await this.options.file.write({ email })
  }
}
