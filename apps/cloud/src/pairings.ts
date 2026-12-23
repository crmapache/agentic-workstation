import { randomBytes } from 'node:crypto'

import type {
  PairHalf,
  DeviceInfo,
  PairStatus,
  PairRequest,
} from '@agentic-workstation/cloud-protocol/account-api'
import { PAIRING_LIFE_MS } from '@agentic-workstation/cloud-protocol/account-api'

import { Refusal } from './replies.ts'

type Pairing = Omit<PairRequest, 'version'> & {
  account: string
  offer: (PairHalf & { from: string }) | null
  sealed: string | null
  isDenied: boolean
  version: number
}

/** Просьб к одному аккаунту разом: больше - кто-то стучится с одного ящика снова и снова. */
const MAX_PER_ACCOUNT = 3

/**
 * Передача ключа аккаунта новому компьютеру (ADR 0276): сервер только переносит половины двух
 * сторон и шифр ключа, сам ничего открыть не может (cloud-protocol/node-pairing). Живёт минуты и
 * лежит в памяти: перезапуск сервера - просьба заново. Порядок шагов держит здесь: половина нового
 * компьютера открывается только после ответа другого, иначе обязательство ничего не стоило бы.
 */
export class Pairings {
  private readonly held = new Map<string, Pairing>()
  private readonly now: () => number

  constructor(now = Date.now) {
    this.now = now
  }

  start(account: string, key: string, device: DeviceInfo, commitment: string): string {
    this.sweep()

    // Тот же компьютер просит заново - прежняя просьба больше не нужна.
    for (const one of this.held.values()) if (one.key === key) this.held.delete(one.id)

    if ([...this.held.values()].filter((one) => one.account === account).length >= MAX_PER_ACCOUNT)
      throw new Refusal('rate-limited', 'Too many computers are waiting, try later.')

    const id = randomBytes(18).toString('base64url')

    this.held.set(id, {
      id,
      account,
      key,
      device,
      commitment,
      offer: null,
      offeredBy: null,
      revealed: null,
      sealed: null,
      isDenied: false,
      expiresAt: this.now() + PAIRING_LIFE_MS,
      version: 1,
    })

    return id
  }

  /** Ход передачи для нового компьютера; чужую просьбу не видно. */
  status(id: string, key: string): PairStatus {
    const one = this.find(id)

    if (!one || one.key !== key) return { state: 'expired' }
    if (one.isDenied) return { state: 'denied' }
    if (one.sealed !== null) return { state: 'allowed', sealed: one.sealed }

    return one.offer ? { state: 'offered', offer: one.offer } : { state: 'waiting' }
  }

  /** Просьба, на которую ещё не ответили, глазами аккаунта, и её версия (сменилась - новости). */
  requestOf(account: string): { request: PairRequest; version: number } | null {
    this.sweep()

    const one = [...this.held.values()].find(
      (pairing) => pairing.account === account && !pairing.isDenied && pairing.sealed === null,
    )

    if (!one) return null

    const { id, device, key, commitment, offeredBy, revealed, expiresAt, version } = one

    return {
      request: { id, device, key, commitment, offeredBy, revealed, expiresAt },
      version,
    }
  }

  /** Компьютер аккаунта показал свою половину. Первый и ведёт передачу, второй опоздал. */
  offer(id: string, account: string, device: string, from: string, half: PairHalf): void {
    const one = this.mine(id, account)

    if (one.offeredBy !== null && one.offeredBy !== device)
      throw new Refusal('bad-request', 'Another computer already answers.')
    if (one.offer) return

    one.offer = { ...half, from }
    one.offeredBy = device
    one.version += 1
  }

  /** Новый компьютер открыл обязательство - только после половины другого. */
  reveal(id: string, key: string, half: PairHalf): string {
    const one = this.find(id)

    if (!one || one.key !== key) throw new Refusal('not-found', 'No such request.')
    if (!one.offer) throw new Refusal('bad-request', 'The other computer has not answered yet.')

    if (!one.revealed) {
      one.revealed = half
      one.version += 1
    }

    return one.account
  }

  /** «Да» (шифр ключа) или «нет» человека; отвечает тот же компьютер, что показал половину. */
  answer(id: string, account: string, device: string, sealed: string | null): Pairing {
    const one = this.mine(id, account)

    if (sealed !== null && (one.offeredBy !== device || !one.revealed))
      throw new Refusal('bad-request', 'Compare the numbers first.')

    if (sealed === null) one.isDenied = true
    else one.sealed = sealed

    one.version += 1

    return one
  }

  private mine(id: string, account: string): Pairing {
    const one = this.find(id)

    if (!one || one.account !== account || one.isDenied || one.sealed !== null)
      throw new Refusal('not-found', 'No such request.')

    return one
  }

  private find(id: string): Pairing | undefined {
    this.sweep()

    return this.held.get(id)
  }

  private sweep() {
    const now = this.now()

    for (const one of this.held.values()) if (one.expiresAt <= now) this.held.delete(one.id)
  }
}
