import { randomBytes } from 'node:crypto'

import type { CloudAccount } from '@agentic-workstation/cloud-protocol/node-account'
import {
  deviceOf,
  accountOf,
  newAccountSecret,
} from '@agentic-workstation/cloud-protocol/node-account'
import type { SigningPair } from '@agentic-workstation/cloud-protocol/node-signer'

import type { Vault } from '../storage/vault'

const SECRET_KEY = 'cloud:account-secret'
/** Прежний ключ после смены: ошибочная смена не теряет его насовсем. */
const PREVIOUS_KEY = 'cloud:previous-secret'
const DEVICE_KEY = 'cloud:device-seed'

/**
 * Ключи облака этого компьютера в хранилище секретов (`cloud.vault`): ключ аккаунта - один на все
 * компьютеры человека, ключ устройства (ADR 0276) - свой, он не покидает компьютер никогда. Без
 * связки ключей ни один на диск не ложится.
 */
export class CloudKeys {
  constructor(private readonly vault: Vault) {}

  get available(): boolean {
    return this.vault.available
  }

  /** Файл ключей был, но не открылся: ключ потерян, а не «ещё не заводился». */
  get wasReset(): boolean {
    return this.vault.wasReset
  }

  /** Ключ аккаунта этого компьютера; null - его ещё нет. */
  account(): CloudAccount | null {
    const stored = this.vault.get(SECRET_KEY)

    return stored ? accountOf(Buffer.from(stored, 'base64url')) : null
  }

  /** Новый ключ аккаунта - только когда прежнего нет. */
  async create(): Promise<CloudAccount> {
    const secret = newAccountSecret()

    await this.vault.set(SECRET_KEY, secret.toString('base64url'))

    return accountOf(secret)
  }

  /** Новый ключ на место текущего; текущий - рядом, на случай ошибочной смены. */
  async replace(secret: Buffer): Promise<void> {
    const current = this.vault.get(SECRET_KEY)

    if (current) await this.vault.set(PREVIOUS_KEY, current)

    await this.vault.set(SECRET_KEY, secret.toString('base64url'))
  }

  /** Ключ устройства: заводится при первой просьбе. null - связки ключей нет. */
  async device(): Promise<SigningPair | null> {
    const stored = this.vault.get(DEVICE_KEY)

    if (stored) return deviceOf(Buffer.from(stored, 'base64url'))
    if (!this.vault.available) return null

    const seed = randomBytes(32)

    await this.vault.set(DEVICE_KEY, seed.toString('base64url'))

    return deviceOf(seed)
  }
}
