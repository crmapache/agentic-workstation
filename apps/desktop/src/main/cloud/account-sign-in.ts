import type {
  AccountStep,
  AccountMerge,
  AccountState,
  AccountOutcome,
  AccountHoldings,
} from '@shared/account'

import type { DeviceInfo, AccountInfo } from '@agentic-workstation/cloud-protocol/account-api'
import { CODE_TRIES, emailSchema } from '@agentic-workstation/cloud-protocol/account-api'
import { accountOf, parseAccountKey } from '@agentic-workstation/cloud-protocol/node-account'
import type { SigningPair } from '@agentic-workstation/cloud-protocol/node-signer'

import type { GuestClient, MemberClient } from './account-client'
import type { AccountDesk } from './account-desk'
import { errorOf } from './account-desk'
import type { CloudBook } from './cloud-books'
import { CloudFault } from './cloud-client'
import type { CloudKeys } from './cloud-keys'
import type { CloudService } from './cloud-service'
import { askForAccountKey } from './pairing-guest'

/** Вход, начатый на этом компьютере: живёт в памяти до конца шага. */
type SignIn = {
  email: string
  /** Жетон входа и аккаунт почты - после верного кода. */
  session: string | null
  account: string | null
  /** Ключ аккаунта получен, но своё ещё не разобрано. */
  secret: Buffer | null
  gone: AbortController
}

export type AccountSignInOptions = {
  cloud: CloudService
  keys: CloudKeys
  guest: (device: SigningPair, life: AbortSignal) => GuestClient
  /** Имя этого компьютера, система и версия IDE. */
  device: () => DeviceInfo
  /** Что здесь есть своего: доски и записи хранилища. */
  holdings: () => AccountHoldings
  /** Книга досок: при входе «только с досками» остальные книги остаются здесь. */
  isBoards: (book: CloudBook) => boolean
  /**
   * Скачать из прежнего аккаунта файлы, которых здесь нет: после смены ключа их уже не достать.
   * Сколько не вышло.
   */
  gatherFiles: () => Promise<number>
  /** «Да» человека системным окном: своё уйдёт в аккаунт этой почты. */
  confirmJoin: (email: string, merge: AccountMerge, holdings: AccountHoldings) => Promise<boolean>
  now?: () => number
  /** Паузы и ожидание передачи ключа - тестам покороче. */
  pairing?: { waitSeconds?: number; retryMs?: number }
}

/** Что вход берёт у службы аккаунта: клиент поднятого подключения и куда деть готовый аккаунт. */
export type SignInHome = {
  member: () => MemberClient | null
  /** Шаг без начатого входа. */
  rest: () => AccountStep
  entered: (info: AccountInfo) => Promise<void>
}

/**
 * Вход в IDE по почте (ADR 0276): код из письма, ключ аккаунта от другого компьютера или ключом
 * восстановления, что делать со своим и привязка почты к ключу. Почта открывает аккаунт, ключ -
 * данные; ключа сервер не видит.
 */
export class AccountSignIn {
  private signIn: SignIn | null = null
  private readonly now: () => number

  constructor(
    private readonly options: AccountSignInOptions,
    private readonly desk: AccountDesk,
    private readonly home: SignInHome,
  ) {
    this.now = options.now ?? Date.now
  }

  /** Вход идёт: шаг показывает он, а не служба. */
  get isActive(): boolean {
    return this.signIn !== null
  }

  /** Бросить начатый вход. */
  drop() {
    this.signIn?.gone.abort()
    this.signIn = null
  }

  /** Прислать код на почту. */
  async sendCode(text: string): Promise<AccountOutcome> {
    const email = emailSchema.safeParse(text)

    if (!email.success) return this.desk.fail('badEmail')

    const device = await this.options.keys.device()

    if (!device) return this.desk.fail('noKeychain')

    this.drop()

    const gone = new AbortController()

    try {
      const reply = await this.options
        .guest(device, gone.signal)
        .sendCode(email.data, this.options.device())

      this.signIn = { email: email.data, session: null, account: null, secret: null, gone }
      this.desk.set({
        step: {
          kind: 'code',
          email: email.data,
          triesLeft: CODE_TRIES,
          againAt: this.now() + reply.againIn,
          expiresAt: this.now() + reply.expiresIn,
        },
      })

      return this.desk.done()
    } catch (error) {
      const code = errorOf(error)

      // 503 на письме - почтовая служба, а не связь человека: слова другие.
      return this.desk.fail(
        error instanceof CloudFault && error.code === 'server' ? 'mailFailed' : code,
      )
    }
  }

  /** Код из письма. Почта новая или ключ уже здесь - вход готов, иначе ждём ключ. */
  async checkCode(code: string): Promise<AccountOutcome> {
    const { signIn } = this
    const { step } = this.desk.state
    const device = await this.options.keys.device()

    if (!signIn || step.kind !== 'code' || !device) return this.desk.fail('signedOut')

    try {
      const client = this.options.guest(device, signIn.gone.signal)
      const reply = await client.checkCode(signIn.email, code)

      if (signIn.gone.signal.aborted) return this.desk.done()

      if (!reply.ok) {
        this.desk.set({ step: { ...step, triesLeft: reply.triesLeft } })

        return this.desk.done()
      }

      signIn.session = reply.session
      signIn.account = reply.account

      const own = this.options.keys.account()

      if (reply.account === null || own?.publicKey === reply.account) return await this.claimOwn()

      this.join(signIn, client)

      return this.desk.done()
    } catch (error) {
      return this.desk.fail(errorOf(error))
    }
  }

  /** Ключ восстановления вместо другого компьютера. */
  async useRecoveryKey(text: string): Promise<AccountOutcome> {
    const { signIn } = this
    const secret = parseAccountKey(text)

    if (!signIn?.account) return this.desk.fail('signedOut')
    if (!secret) return this.desk.fail('badKey')
    if (accountOf(secret).publicKey !== signIn.account) return this.desk.fail('wrongKey')

    return this.received(signIn, secret)
  }

  /** Что сделать со своим; force - перейти, хотя часть файлов прежнего аккаунта не скачалась. */
  async merge(choice: AccountMerge, force = false): Promise<AccountOutcome> {
    const { signIn } = this
    const { step } = this.desk.state

    if (!signIn?.secret || step.kind !== 'merge') return this.desk.fail('signedOut')

    // Своё уходит в аккаунт почты - вопрос системным окном: сломанное окно не увезёт его молча.
    if (choice !== 'none' && !(await this.options.confirmJoin(signIn.email, choice, step.holdings)))
      return this.desk.fail('cancelled')

    // И для «оставить здесь»: байты, которые есть только в прежнем облаке, новый ключ не откроет.
    if (!force) {
      const missing = await this.options.gatherFiles()

      if (missing > 0) return { ...this.desk.fail('filesMissing'), count: missing }
    }

    return this.enter(signIn, signIn.secret, choice)
  }

  /** Уйти со шага входа: другая почта или передумал. */
  cancel(): AccountState {
    this.drop()
    this.desk.set({ step: this.home.rest() })

    return this.desk.state
  }

  /** Попросить ключ у другого компьютера; итог приходит состоянием, а не ответом. */
  private join(signIn: SignIn, client: GuestClient) {
    const step = { kind: 'joining' as const, email: signIn.email, isDenied: false }

    this.desk.set({ step: { ...step, number: null, from: null } })

    askForAccountKey({
      client,
      session: signIn.session ?? '',
      account: signIn.account ?? '',
      info: this.options.device(),
      onNumber: (number, from) => this.desk.set({ step: { ...step, number, from } }),
      signal: signIn.gone.signal,
      ...this.options.pairing,
    })
      .then(async (result) => {
        if (signIn.gone.signal.aborted || signIn.secret) return

        if (Buffer.isBuffer(result)) await this.received(signIn, result)
        // Отказ или вышел срок: ключ восстановления всё ещё можно ввести здесь же.
        else
          this.desk.set({
            step: { ...step, number: null, from: null, isDenied: result === 'denied' },
          })
      })
      .catch((error: unknown) => {
        if (!signIn.gone.signal.aborted) console.warn('[account] ключ не получен', error)
      })
  }

  /** Ключ получен: своего здесь нет - входим сразу, есть - спрашиваем, что с ним делать. */
  private async received(signIn: SignIn, secret: Buffer): Promise<AccountOutcome> {
    signIn.secret = secret

    const holdings = this.options.holdings()

    if (
      holdings.boards + holdings.secrets + holdings.artifacts === 0 ||
      this.options.cloud.isHome(secret)
    )
      return this.enter(signIn, secret, 'all')

    this.desk.set({ step: { kind: 'merge', email: signIn.email, holdings } })

    return this.desk.done()
  }

  private async enter(
    signIn: SignIn,
    secret: Buffer,
    choice: AccountMerge,
  ): Promise<AccountOutcome> {
    await this.options.cloud.join(secret, { keySaved: true }, (book) =>
      choice === 'none' ? true : choice === 'boards' ? !this.options.isBoards(book) : false,
    )

    return this.finish(signIn)
  }

  /** Почта новая или ключ уже свой: привязать её к ключу этого компьютера. */
  private async claimOwn(): Promise<AccountOutcome> {
    const { signIn } = this
    const { cloud } = this.options

    if (!signIn) return this.desk.fail('signedOut')

    const { failure } = cloud.state()

    // Прежний аккаунт удалён или его ключ пропал: почте новой нужен новый ключ.
    if (failure === 'deleted' || failure === 'keyLost') await cloud.forgetAccount()
    if (!cloud.connection) await cloud.setEnabled(true)

    return this.finish(signIn)
  }

  private async finish(signIn: SignIn): Promise<AccountOutcome> {
    const member = this.home.member()

    if (!member) return this.desk.fail('noKeychain')

    try {
      const info = await member.claim(signIn.session ?? '', this.options.device())

      this.signIn = null
      await this.home.entered(info)
      // Синхронизация могла встать на отказе («ждёт входа»): теперь её пустят.
      await this.options.cloud.setEnabled(true)

      return this.desk.done()
    } catch (error) {
      return this.desk.fail(errorOf(error))
    }
  }
}
