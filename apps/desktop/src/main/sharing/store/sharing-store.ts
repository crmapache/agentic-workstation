import { localFormat } from '@shared/local-format'
import type { ShareUsage, ShareRequest } from '@shared/sharing'

import type { ShareKey } from '../wire/share-key'
import { newShareKey } from '../wire/share-key'
import type { ShareRefusal } from '../wire/share-proof'
import type { JsonFile } from '../../storage/json-file'
import type { Vault } from '../../remote/store/remote-store'
import type { KeyPair } from '../../remote/wire/crypto'
import { addressOf, exportPrivate, restoreKeyPair, generateKeyPair } from '../../remote/wire/crypto'
import type { StoredGuest, StoredSharing, StoredJoinedKey, StoredSharedKey } from './sharing-state'
import { NO_USAGE, parseSharing, REVOKED_KEPT } from './sharing-state'

const DAY_MS = 24 * 60 * 60_000

const SAVE_MS = 1000

/** Во сколько раз идущий ход может перерасти потолок дня. */
const OVERRUN = 1.25

const DAY = localFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })

/** День расхода по местным часам хозяина. */
export const dayOf = (at: number): string => DAY.format(at)

type Keys = { identity: KeyPair; signing: KeyPair; address: Buffer }

/**
 * Книга общих аккаунтов: выданные и вставленные ключи, их секреты и собственные ключи IDE на релее.
 * Адрес свой, а не Remote Control: выключенный телефон не рвёт гостей, и наоборот. Нет системного
 * хранилища - секреты живут в памяти до перезапуска, на диск открытым текстом не ложатся.
 */
export class SharingStore {
  private keys: Keys | null = null
  private readonly memory = new Map<string, Buffer>()
  private saveTimer: NodeJS.Timeout | null = null
  private writing: Promise<void> = Promise.resolve()
  private dirty = false

  private constructor(
    private state: StoredSharing,
    private readonly file: JsonFile<StoredSharing>,
    private readonly vault: Vault,
    private readonly now: () => number,
  ) {}

  static async load(
    file: JsonFile<StoredSharing>,
    vault: Vault,
    now: () => number = Date.now,
  ): Promise<SharingStore> {
    return new SharingStore(parseSharing(await file.read()), file, vault, now)
  }

  get keysKept(): boolean {
    return this.vault.available()
  }

  get shared(): readonly StoredSharedKey[] {
    return this.state.shared
  }

  get joined(): readonly StoredJoinedKey[] {
    return this.state.joined
  }

  /** Есть ли с кем говорить: без ключей IDE на релей не звонит. */
  get isUsed(): boolean {
    return this.state.shared.length + this.state.joined.length + this.state.revoked.length > 0
  }

  identity(): KeyPair {
    return this.loadKeys().identity
  }

  signing(): KeyPair {
    return this.loadKeys().signing
  }

  address(): Buffer {
    return this.loadKeys().address
  }

  secretOf(id: string): Buffer | null {
    const sealed = this.state.secrets[id]

    return sealed ? this.vault.open(sealed) : (this.memory.get(id) ?? null)
  }

  /** Выпустить ключ. Возвращается он один раз: книга помнит секрет, но показать его некому. */
  issue(request: ShareRequest, who = ''): ShareKey {
    const key = newShareKey(request.provider, this.address().toString('base64url'))
    const now = this.now()

    this.keepSecret(key.id, key.secret)
    this.state.shared = [
      ...this.state.shared,
      {
        id: key.id,
        provider: request.provider,
        accountId: request.accountId,
        who,
        replaced: false,
        label: request.label,
        createdAt: now,
        expiresAt: request.days === null ? null : now + request.days * DAY_MS,
        dailyTokens: request.dailyTokens,
        paused: false,
        guest: null,
        lastSeenAt: null,
        day: dayOf(now),
        today: NO_USAGE,
        total: NO_USAGE,
      },
    ]
    this.saveNow()

    return key
  }

  find(id: string): StoredSharedKey | undefined {
    return this.state.shared.find((key) => key.id === id)
  }

  /** Пустить ли гостя; первый пришедший привязывает ключ к своему компьютеру. */
  admit(id: string, address: string, staticPub: string): ShareRefusal | null {
    const key = this.find(id)

    if (!key) return 'revoked'
    if (this.isExpired(key)) return 'expired'

    if (key.guest) {
      return key.guest.address === address && key.guest.staticPub === staticPub ? null : 'taken'
    }

    const guest: StoredGuest = { address, staticPub, label: '', since: this.now() }

    this.patch(id, { guest })

    return null
  }

  isExpired(key: Pick<StoredSharedKey, 'expiresAt'>): boolean {
    return key.expiresAt !== null && this.now() >= key.expiresAt
  }

  /** Потолок дня исчерпан: новый ход не начнётся до завтра. */
  isSpent(key: StoredSharedKey): boolean {
    return key.dailyTokens !== null && this.todayOf(key).tokens >= key.dailyTokens
  }

  /** Ход, начатый до потолка, дописывается, но не без конца: дальше запаса его обрывают. */
  isOverrun(key: StoredSharedKey): boolean {
    return key.dailyTokens !== null && this.todayOf(key).tokens >= key.dailyTokens * OVERRUN
  }

  /** Расход сегодня: вчерашний счёт сам собой становится нулём. */
  todayOf(key: Pick<StoredSharedKey, 'day' | 'today'>): ShareUsage {
    return key.day === dayOf(this.now()) ? key.today : NO_USAGE
  }

  spend(id: string, spent: ShareUsage): void {
    const key = this.find(id)

    if (!key) return

    const today = this.todayOf(key)

    this.change(id, {
      day: dayOf(this.now()),
      // Поправка к запросу, начатому вчера, сегодняшний счёт не уменьшает.
      today: {
        turns: today.turns + spent.turns,
        tokens: Math.max(0, today.tokens + spent.tokens),
      },
      total: { turns: key.total.turns + spent.turns, tokens: key.total.tokens + spent.tokens },
    })
    this.save()
  }

  /** Решение о доступе - на диск сразу: сбой IDE не должен вернуть отозванное. */
  patch(id: string, patch: Partial<Omit<StoredSharedKey, 'id'>>): void {
    this.change(id, patch)
    this.saveNow()
  }

  /** Когда гость был на связи и сколько потратил: теряется секунда - не беда. */
  note(id: string, patch: Partial<Pick<StoredSharedKey, 'guest' | 'lastSeenAt'>>): void {
    this.change(id, patch)
    this.save()
  }

  /** Выпуск не дошёл до диска: ключа никто не получил, и второй раз его не показать. */
  withdraw(id: string): void {
    this.state.shared = this.state.shared.filter((key) => key.id !== id)
    this.dropSecret(id)
    this.save()
  }

  /** Отозвать: секрет остаётся только для того, чтобы подписать гостю отказ. */
  revoke(id: string): void {
    if (!this.find(id)) return

    const revoked = [...this.state.revoked, id]
    const forgotten = revoked.slice(0, -REVOKED_KEPT)

    this.state.shared = this.state.shared.filter((key) => key.id !== id)
    this.state.revoked = revoked.slice(-REVOKED_KEPT)
    for (const old of forgotten) this.dropSecret(old)
    this.saveNow()
  }

  join(key: ShareKey): void {
    this.keepSecret(key.id, key.secret)
    this.state.joined = [
      ...this.state.joined,
      { id: key.id, provider: key.provider, host: key.host, hostLabel: '', addedAt: this.now() },
    ]
    this.saveNow()
  }

  nameHost(id: string, hostLabel: string): void {
    if (this.state.joined.some((key) => key.id === id && key.hostLabel === hostLabel)) return

    this.state.joined = this.state.joined.map((key) =>
      key.id === id ? { ...key, hostLabel } : key,
    )
    this.save()
  }

  leave(id: string): void {
    this.state.joined = this.state.joined.filter((key) => key.id !== id)
    this.dropSecret(id)
    this.saveNow()
  }

  /** Дописать на диск всё, что ещё не легло; не легло - исключение. */
  async flush(): Promise<void> {
    if (this.dirty) this.saveNow()

    await this.writing
  }

  private loadKeys(): Keys {
    this.keys ??= this.restoreKeys() ?? this.createKeys()

    return this.keys
  }

  private restoreKeys(): Keys | null {
    const [identity, signing] = [this.state.identity, this.state.signing].map((sealed) =>
      sealed ? this.vault.open(sealed) : null,
    )

    if (!identity || !signing) return null

    const pair = restoreKeyPair(signing)

    return { identity: restoreKeyPair(identity), signing: pair, address: addressOf(pair.publicKey) }
  }

  private createKeys(): Keys {
    const [identity, signing] = [generateKeyPair(), generateKeyPair()]

    if (this.vault.available()) {
      this.state.identity = this.vault.seal(exportPrivate(identity.privateKey))
      this.state.signing = this.vault.seal(exportPrivate(signing.privateKey))
      this.save()
    }

    return { identity, signing, address: addressOf(signing.publicKey) }
  }

  private keepSecret(id: string, secret: Buffer) {
    if (this.vault.available()) this.state.secrets[id] = this.vault.seal(secret)
    else this.memory.set(id, secret)
  }

  private dropSecret(id: string) {
    this.memory.delete(id)
    this.state.secrets = Object.fromEntries(
      Object.entries(this.state.secrets).filter(([known]) => known !== id),
    )
  }

  /** Без хранилища секретов на диске ключ без секрета обещал бы то, чего уже нет. */
  private persisted(): StoredSharing {
    const kept = (key: { id: string }) => key.id in this.state.secrets

    return {
      ...this.state,
      shared: this.state.shared.filter(kept),
      joined: this.state.joined.filter(kept),
    }
  }

  private change(id: string, patch: Partial<StoredSharedKey>) {
    this.state.shared = this.state.shared.map((key) => (key.id === id ? { ...key, ...patch } : key))
  }

  /** Расход меняется на каждом ходе: запись - не чаще раза в секунду. */
  private save() {
    this.dirty = true
    this.saveTimer ??= setTimeout(() => this.saveNow(), SAVE_MS)
    this.saveTimer.unref()
  }

  private saveNow() {
    if (this.saveTimer) clearTimeout(this.saveTimer)

    this.saveTimer = null
    this.dirty = false
    this.writing = this.writing.catch(() => undefined).then(() => this.file.write(this.persisted()))
    this.writing.catch((error: unknown) => {
      this.dirty = true
      console.warn('[sharing] книга ключей не записалась', error)
    })
  }
}
