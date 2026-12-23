import { hash, randomInt, randomBytes, timingSafeEqual } from 'node:crypto'

import {
  CODE_TRIES,
  CODE_LIFE_MS,
  CODE_AGAIN_MS,
  SESSION_LIFE_MS,
} from '@agentic-workstation/cloud-protocol/account-api'

import { ANONYMOUS } from './callers.ts'
import type { Take } from './rate-limit.ts'
import { RateLimit } from './rate-limit.ts'
import { limitRefusal } from './replies.ts'

type Code = { hash: string; triesLeft: number; sentAt: number; expiresAt: number }
type Session = { email: string; device: string; expiresAt: number }

export type SignInLimits = {
  /** Писем в час на один адрес с одного компьютера и сети. */
  lettersPerHour: number
  /** Писем в час на один адрес отовсюду: чужой не завалит ящик, но и хозяина не запрёт. */
  lettersPerEmailHour: number
  /** Писем в сутки со всего сервера: у почтового ящика отправителя свой суточный предел. */
  lettersPerDay: number
  /** Неверных кодов в сутки на один адрес. */
  wrongCodesPerDay: number
  maxTrackedKeys: number
}

const HOUR = 60 * 60_000
const DAY = 24 * HOUR
/** Кодов и входов в памяти разом: сверх этого старейшие уходят. */
const MAX_HELD = 20_000

const digest = (text: string) => hash('sha256', text)
const isSame = (one: string, two: string) =>
  one.length === two.length && timingSafeEqual(Buffer.from(one), Buffer.from(two))

/**
 * Вход по коду из письма (ADR 0276). Коды и входы живут минуты и лежат в памяти: на диск не
 * попадает ни код, ни адрес того, кто так и не завёл аккаунт. Код привязан к компьютеру, который
 * его просил: чужая просьба на тот же адрес не гасит код хозяина и не подбирает его.
 */
export class SignIn {
  private readonly codes = new Map<string, Code>()
  private readonly sessions = new Map<string, Session>()
  private readonly now: () => number
  private readonly fromHere: RateLimit
  private readonly toEmail: RateLimit
  private readonly letters: RateLimit
  private readonly wrong: RateLimit

  constructor(limits: SignInLimits, now = Date.now) {
    const limiter = (limit: number, windowMs: number) =>
      new RateLimit({ limit, windowMs, maxKeys: limits.maxTrackedKeys, now })

    this.now = now
    this.fromHere = limiter(limits.lettersPerHour, HOUR)
    this.toEmail = limiter(limits.lettersPerEmailHour, HOUR)
    this.letters = limiter(limits.lettersPerDay, DAY)
    this.wrong = limiter(limits.wrongCodesPerDay, DAY)
  }

  /** Новый код для письма. Просят слишком часто - отказ: он одинаков для любого адреса. */
  issue(email: string, device: string, caller: string): string {
    const now = this.now()
    const key = this.keyOf(email, device)
    const last = this.codes.get(key)

    if (last && now - last.sentAt < CODE_AGAIN_MS) this.refuse('limited')

    const here = caller === ANONYMOUS ? device : caller

    this.refuse(this.fromHere.take(`${email}\n${here}`))
    this.refuse(this.fromHere.take(here))
    this.refuse(this.toEmail.take(email))
    this.refuse(this.letters.take('all'))

    const code = String(randomInt(1_000_000)).padStart(6, '0')

    this.codes.delete(key)
    this.codes.set(key, {
      hash: digest(`${key}\n${code}`),
      triesLeft: CODE_TRIES,
      sentAt: now,
      expiresAt: now + CODE_LIFE_MS,
    })
    this.trim(this.codes)

    return code
  }

  /** Письмо не ушло: кода будто не было, просить снова можно сразу. */
  cancel(email: string, device: string): void {
    this.codes.delete(this.keyOf(email, device))
  }

  /** Проверить код: верный гаснет сразу и открывает вход, неверный тратит попытку. */
  check(
    email: string,
    device: string,
    code: string,
  ): { ok: true; session: string } | { ok: false; triesLeft: number } {
    const now = this.now()
    const key = this.keyOf(email, device)
    const held = this.codes.get(key)

    if (!held || held.expiresAt <= now || held.triesLeft <= 0) return { ok: false, triesLeft: 0 }

    if (!isSame(held.hash, digest(`${key}\n${code}`))) {
      this.refuse(this.wrong.take(email))
      held.triesLeft -= 1

      return { ok: false, triesLeft: held.triesLeft }
    }

    this.codes.delete(key)

    const session = randomBytes(32).toString('base64url')

    this.sessions.set(session, { email, device, expiresAt: now + SESSION_LIFE_MS })
    this.trim(this.sessions)

    return { ok: true, session }
  }

  /** Почта этого входа; null - вход устарел или открыт другим компьютером. */
  emailOf(session: string, device: string | null): string | null {
    const held = this.sessions.get(session)

    return held && held.device === device && held.expiresAt > this.now() ? held.email : null
  }

  /** Вход больше не нужен: компьютер подключён. */
  finish(session: string): void {
    this.sessions.delete(session)
  }

  dispose(): void {
    for (const limit of [this.fromHere, this.toEmail, this.letters, this.wrong]) limit.dispose()
  }

  private keyOf(email: string, device: string): string {
    return `${email}\n${device}`
  }

  private refuse(take: Take) {
    if (take !== 'ok') throw limitRefusal(take, 'Too many codes asked, try later.')
  }

  /** Старое и лишнее - вон: Map помнит порядок вставки, первые - самые старые. */
  private trim(held: Map<string, { expiresAt: number }>) {
    const now = this.now()

    for (const [key, { expiresAt }] of held) {
      if (expiresAt > now && held.size <= MAX_HELD) break

      held.delete(key)
    }
  }
}
