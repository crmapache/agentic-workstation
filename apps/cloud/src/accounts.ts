import type { DatabaseSync, StatementSync } from 'node:sqlite'

import type { DeviceInfo, AccountInfo } from '@agentic-workstation/cloud-protocol/account-api'
import { deviceInfoSchema } from '@agentic-workstation/cloud-protocol/account-api'

import type { Signer } from './auth.ts'
import type { Row } from './db.ts'
import { num } from './db.ts'
import { Refusal } from './replies.ts'
import type { Space } from './space.ts'

/** Компьютеров у одного аккаунта: список, а не свалка разовых ключей. */
const MAX_DEVICES = 50

/** Чаще этого отметка «был» не пишется: забор встаёт заново каждые полминуты. */
const SEEN_STEP_MS = 10 * 60_000

const text = (row: Row | undefined, column: string): string | null => {
  const value = row?.[column]

  return typeof value === 'string' ? value : null
}

const infoOf = (row: Row): DeviceInfo =>
  deviceInfoSchema.parse({ name: row['name'], platform: row['platform'], app: row['app'] })

/**
 * Аккаунты по почте (ADR 0276): какая почта к какому ключу привязана, какие компьютеры в аккаунте
 * и какие аккаунты удалены. Почта - единственное, что сервер знает о человеке; содержимое записей
 * остаётся шифром.
 *
 * Компьютер узнаётся своим ключом устройства. Пока из аккаунта никого не убирали, новый компьютер с
 * ключом аккаунта встаёт в список сам (так появляются обновившиеся прежние версии IDE). Убрали
 * хотя бы один - аккаунт становится строгим: ключа аккаунта мало, нужен вход по почте или «да» с
 * другого компьютера. Иначе убранный вернулся бы под новым ключом устройства.
 */
export class Accounts {
  private readonly db: DatabaseSync
  private readonly space: Space
  private readonly now: () => number
  private readonly account: StatementSync
  private readonly insert: StatementSync
  private readonly gravestone: StatementSync
  private readonly emailOf: StatementSync
  private readonly keyOf: StatementSync
  private readonly deviceOf: StatementSync
  private readonly devicesOf: StatementSync
  private readonly saveDevice: StatementSync
  private readonly seeDevice: StatementSync
  private readonly seeOlder: StatementSync

  constructor(db: DatabaseSync, space: Space, now = Date.now) {
    this.db = db
    this.space = space
    this.now = now
    this.account = db.prepare('SELECT strict, older_seen_at FROM accounts WHERE key = ?')
    this.insert = db.prepare('INSERT INTO accounts (key, created_at, seen_at) VALUES (?, ?, ?)')
    this.gravestone = db.prepare('SELECT 1 AS gone FROM deleted_accounts WHERE key = ?')
    this.emailOf = db.prepare('SELECT email FROM emails WHERE account = ?')
    this.keyOf = db.prepare('SELECT account FROM emails WHERE email = ?')
    this.deviceOf = db.prepare('SELECT * FROM devices WHERE account = ? AND key = ?')
    this.devicesOf = db.prepare(
      'SELECT * FROM devices WHERE account = ? AND removed_at IS NULL ORDER BY added_at, key',
    )
    this.saveDevice = db.prepare(
      'INSERT INTO devices (account, key, name, platform, app, added_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (account, key) DO UPDATE SET name = excluded.name, platform = excluded.platform, app = excluded.app, seen_at = excluded.seen_at, removed_at = NULL',
    )
    this.seeDevice = db.prepare(
      'UPDATE devices SET seen_at = ? WHERE account = ? AND key = ? AND seen_at < ?',
    )
    this.seeOlder = db.prepare(
      'UPDATE accounts SET older_seen_at = ? WHERE key = ? AND COALESCE(older_seen_at, 0) < ?',
    )
  }

  /** Пустить ли запрос аккаунта: удалённый - никогда, убранный компьютер - нет. */
  admit(signer: Signer): void {
    this.assertAlive(signer.key)

    const account = this.account.get(signer.key) as Row | undefined

    // Аккаунта ещё нет: первая запись его заведёт, и списка компьютеров у него пока нет.
    if (!account) return

    const now = this.now()
    const isStrict = num(account, 'strict') === 1

    if (signer.device === null) {
      if (isStrict)
        throw new Refusal('device-unknown', 'Update this app: the account asks for a device key.')

      this.seeOlder.run(now, signer.key, now - SEEN_STEP_MS)

      return
    }

    const device = this.deviceOf.get(signer.key, signer.device) as Row | undefined

    if (device && device['removed_at'] !== null)
      throw new Refusal('device-removed', 'This computer was removed from the account.')

    if (!device && isStrict)
      throw new Refusal('device-unknown', 'Sign in by email to add this computer.')

    if (device) this.seeDevice.run(now, signer.key, signer.device, now - SEEN_STEP_MS)
  }

  /** Аккаунт не удалён: отметка удаления вечная, иначе старый компьютер залил бы всё обратно. */
  assertAlive(key: string): void {
    if (this.gravestone.get(key) !== undefined)
      throw new Refusal('account-deleted', 'This account was deleted.')
  }

  /** Ключ аккаунта этой почты; null - почта новая. */
  accountOf(email: string): string | null {
    return text(this.keyOf.get(email), 'account')
  }

  isMember(key: string, device: string | null): boolean {
    const row = device === null ? undefined : (this.deviceOf.get(key, device) as Row | undefined)

    return row !== undefined && row['removed_at'] === null
  }

  /**
   * Привязать почту: вход подтвердил адрес, подпись - ключ. У почты уже другой ключ - отказ: ключ
   * того аккаунта надо сначала получить. У ключа другая почта - меняется на новую.
   */
  claim(signer: Signer, email: string, device: DeviceInfo, admitNew: () => void): void {
    const key = this.deviceKey(signer)

    this.transaction(() => {
      this.assertAlive(signer.key)

      const owner = this.accountOf(email)

      if (owner !== null && owner !== signer.key)
        throw new Refusal('email-taken', 'This email has another account key.')

      if (this.account.get(signer.key) === undefined) {
        admitNew()
        this.insert.run(signer.key, this.now(), this.now())
      }

      this.db.prepare('DELETE FROM emails WHERE account = ?').run(signer.key)
      this.db
        .prepare('INSERT INTO emails (email, account, created_at) VALUES (?, ?, ?)')
        .run(email, signer.key, this.now())
      this.putDevice(signer.key, key, device)
    })
  }

  /** Компьютер назвался: имя и версия обновились. Аккаунта ещё нет - запоминать нечего. */
  hello(signer: Signer, device: DeviceInfo): void {
    if (this.account.get(signer.key) !== undefined)
      this.putDevice(signer.key, this.deviceKey(signer), device)
  }

  /** Впустить компьютер с «да» другого: ключ устройства в списке ещё до первого его запроса. */
  welcome(key: string, device: string, info: DeviceInfo): void {
    if (this.account.get(key) !== undefined) this.putDevice(key, device, info)
  }

  /**
   * Убрать компьютер (null - прежние версии IDE разом). Себя убирают при выходе - это не потеря
   * компьютера, и аккаунт строгим от этого не становится.
   */
  remove(signer: Signer, device: string | null): void {
    this.transaction(() => {
      if (device !== null)
        this.db
          .prepare('UPDATE devices SET removed_at = ? WHERE account = ? AND key = ?')
          .run(this.now(), signer.key, device)

      if (device !== signer.device)
        this.db
          .prepare('UPDATE accounts SET strict = 1, older_seen_at = NULL WHERE key = ?')
          .run(signer.key)
    })
  }

  info(signer: Signer): AccountInfo {
    const account = this.account.get(signer.key) as Row | undefined

    return {
      email: text(this.emailOf.get(signer.key), 'email'),
      devices: (this.devicesOf.all(signer.key) as Row[]).map((row) => ({
        ...infoOf(row),
        key: String(row['key']),
        addedAt: num(row, 'added_at'),
        seenAt: num(row, 'seen_at'),
        isHere: row['key'] === signer.device,
      })),
      olderSeenAt: account?.['older_seen_at'] ? num(account, 'older_seen_at') : null,
      usage: this.space.usage(signer.key),
    }
  }

  /** Привязана ли к аккаунту почта: публичные страницы открывает только такой. */
  hasEmail(key: string): boolean {
    return this.emailOf.get(key) !== undefined
  }

  /**
   * Удалить аккаунт: записи, части (строки; файлы убирает Parts), публичные страницы с комментариями,
   * почта, компьютеры. Остаётся
   * отметка на открытом ключе, без данных: по ней любой его компьютер получает отказ, а не пустой
   * аккаунт, который он принял бы за откат сервера и залил бы заново.
   */
  delete(key: string): void {
    this.transaction(() => {
      for (const table of ['records', 'parts', 'reservations', 'devices', 'emails', 'pages'])
        this.db.prepare(`DELETE FROM ${table} WHERE account = ?`).run(key)

      this.db.prepare('DELETE FROM accounts WHERE key = ?').run(key)
      this.db
        .prepare('INSERT OR IGNORE INTO deleted_accounts (key, deleted_at) VALUES (?, ?)')
        .run(key, this.now())
    })
  }

  private deviceKey(signer: Signer): string {
    if (signer.device === null)
      throw new Refusal('bad-request', 'Sign the request with the device key too.')

    return signer.device
  }

  private putDevice(account: string, key: string, info: DeviceInfo) {
    if (!this.isMember(account, key) && this.devicesOf.all(account).length >= MAX_DEVICES)
      throw new Refusal('bad-request', `An account holds up to ${MAX_DEVICES} computers.`)

    const now = this.now()

    this.saveDevice.run(account, key, info.name, info.platform, info.app, now, now)
  }

  private transaction(work: () => void) {
    this.db.exec('BEGIN IMMEDIATE')

    try {
      work()
      this.db.exec('COMMIT')
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')

      throw error
    }
  }
}
