import type { DatabaseSync, StatementSync } from 'node:sqlite'

import type { AccountUsage } from '@agentic-workstation/cloud-protocol/account-api'
import { RESERVE_LIFE_MS } from '@agentic-workstation/cloud-protocol/account-api'

import type { Row } from './db.ts'
import { num } from './db.ts'
import { Refusal } from './replies.ts'

export type SpaceLimits = {
  /** Место аккаунта: записи, файлы и артефакты вместе. */
  maxAccountBytes: number
  /** Сколько из него всегда держится за записями: файлам и артефактам его не занять. */
  coreReserveBytes: number
}

/** Что растёт: записи (доски, хранилище, настройки) или файлы с артефактами. */
export type SpaceKind = 'records' | 'parts'

/**
 * Место аккаунта (ADR 0276): один предел на всё, считает его сервер теми же байтами, что хранит.
 * Файл занимает место целиком до первой части (reserve): иначе большой файл упирался бы в предел
 * на последней части, а загруженная половина уже лежала бы в счёт человека. Не догрузился за
 * RESERVE_LIFE_MS - место возвращается, а его части убирает Parts.
 */
export class Space {
  private readonly limits: SpaceLimits
  private readonly now: () => number
  private readonly account: StatementSync
  private readonly promised: StatementSync
  private readonly promiseOf: StatementSync
  private readonly promise: StatementSync
  private readonly shrink: StatementSync
  private readonly forget: StatementSync
  private readonly late: StatementSync
  private readonly words: StatementSync

  constructor(db: DatabaseSync, limits: SpaceLimits, now = Date.now) {
    this.limits = limits
    this.now = now
    this.account = db.prepare(
      'SELECT bytes, part_bytes, artifact_bytes FROM accounts WHERE key = ?',
    )
    this.promised = db.prepare(
      'SELECT COALESCE(SUM(bytes), 0) AS bytes FROM reservations WHERE account = ? AND expires_at > ?',
    )
    this.promiseOf = db.prepare(
      'SELECT bytes FROM reservations WHERE account = ? AND file = ? AND expires_at > ?',
    )
    this.promise = db.prepare(
      'INSERT INTO reservations (account, file, bytes, expires_at) VALUES (?, ?, ?, ?) ON CONFLICT (account, file) DO UPDATE SET bytes = excluded.bytes, expires_at = excluded.expires_at',
    )
    this.shrink = db.prepare(
      'UPDATE reservations SET bytes = bytes - ?, expires_at = ? WHERE account = ? AND file = ?',
    )
    this.forget = db.prepare('DELETE FROM reservations WHERE account = ? AND file = ?')
    this.words = db.prepare(
      'UPDATE accounts SET part_bytes = MAX(0, part_bytes + ?), artifact_bytes = MAX(0, artifact_bytes + ?) WHERE key = ?',
    )
    this.late = db.prepare('SELECT account, file FROM reservations WHERE expires_at <= ?')
  }

  usage(key: string): AccountUsage {
    const account = this.account.get(key) as Row | undefined
    const artifacts = num(account, 'artifact_bytes')

    return {
      limit: this.limits.maxAccountBytes,
      records: num(account, 'bytes'),
      files: num(account, 'part_bytes') - artifacts,
      artifacts,
      reserved: this.promisedOf(key),
    }
  }

  /**
   * Пустит ли предел прибавку grown. own - обещанное этому же файлу: его часть не занимает места
   * второй раз. Прибавка, которая аккаунт не растит, проходит и сверх предела: человек с полным
   * аккаунтом правит, удаляет и освобождает место.
   */
  check(key: string, kind: SpaceKind, grown: number, own = 0): void {
    if (grown - own <= 0) return

    const usage = this.usage(key)
    const parts = usage.files + usage.artifacts + usage.reserved - own
    const total = usage.records + parts
    const roomForAll = this.limits.maxAccountBytes - total
    const roomForParts = this.limits.maxAccountBytes - this.limits.coreReserveBytes - parts
    const room = kind === 'records' ? roomForAll : Math.min(roomForAll, roomForParts)

    if (grown <= room) return

    throw new Refusal(
      'account-full',
      `The account holds ${total} of ${this.limits.maxAccountBytes} bytes; this adds ${grown} more.`,
    )
  }

  /** Учесть то, что хранится не частями: слова гостей на публичных страницах - в месте артефактов. */
  count(key: string, bytes: number): void {
    if (bytes !== 0) this.words.run(bytes, bytes, key)
  }

  /** Занять место под файл целиком. Повтор той же просьбы заменяет прежнюю, а не складывается. */
  reserve(key: string, file: string, bytes: number, held: number): void {
    const own = this.promisedTo(key, file)
    // Загруженные раньше части уже в счёте аккаунта: обещаем только остаток.
    const rest = Math.max(0, bytes - held)

    this.check(key, 'parts', rest, own)

    if (rest === 0) this.forget.run(key, file)
    else this.promise.run(key, file, rest, this.now() + RESERVE_LIFE_MS)
  }

  /** Обещанное файлу: столько из прибавки уже учтено. */
  promisedTo(key: string, file: string): number {
    return num(this.promiseOf.get(key, file, this.now()), 'bytes')
  }

  /** Часть легла: обещанное файлу уменьшается на неё, последняя часть снимает обещание. */
  spend(key: string, file: string, bytes: number): void {
    const own = this.promisedTo(key, file)

    if (own === 0) return
    if (bytes >= own) this.forget.run(key, file)
    // Файл идёт - срок отодвигается: большой файл на медленной сети грузится дольше часа.
    else this.shrink.run(bytes, this.now() + RESERVE_LIFE_MS, key, file)
  }

  /** Снять обещание файлу. */
  release(key: string, file: string): void {
    this.forget.run(key, file)
  }

  /** Файлы, которые не догрузились в срок. */
  expired(): { account: string; file: string }[] {
    return (this.late.all(this.now()) as Row[]).map((row) => ({
      account: String(row['account']),
      file: String(row['file']),
    }))
  }

  private promisedOf(key: string): number {
    return num(this.promised.get(key, this.now()), 'bytes')
  }
}
