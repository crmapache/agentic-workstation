import type { Channel } from '../wire/channels'
import { SealedLine } from '../wire/sealed-line'
import type { ShareRefusal } from '../wire/share-proof'
import { helloProof, refusedProof, welcomeProof } from '../wire/share-proof'
import type { KeyPair, SessionKeys } from '../../remote/wire/crypto'
import {
  agree,
  sameSecret,
  exportPublic,
  importPublic,
  deriveSession,
  generateKeyPair,
} from '../../remote/wire/crypto'
import type { Envelope } from '../../remote/wire/frame'
import { decodeAddress, encodeAddress } from '../../remote/wire/frame'
import { GONE_MS, plainFrame, SILENCE_MS } from './share-line.constants'
import type { KeyStatus, ShareHello } from './share-messages'
import { parseGreeting, SHARE_PROTOCOL } from './share-messages'
import { ShareSession } from './share-session'

/** Книга выданных ключей глазами связи. */
export type HostBook = {
  /** Секрет ключа, в том числе отозванного: отказ тоже надо подписать. Не наш - null. */
  secretOf: (keyId: string) => Buffer | null
  /** Пустить ли этого гостя; первый пришедший привязывает ключ к своему компьютеру. */
  admit: (keyId: string, guest: string, staticPub: string) => ShareRefusal | null
}

export type HostLinkOptions = {
  address: Buffer
  identity: KeyPair
  self: { label: string; app: string }
  /** Отдать кадр релею; линии нет - false. */
  post: (frame: Buffer) => boolean
  book: HostBook
  onOpen: (keyId: string, channel: Channel, request: unknown) => void
  onGuest: (keyId: string, guest: { label: string; app: string } | null) => void
  statusOf: (keyId: string) => KeyStatus
  batchMs?: () => number
  now?: () => number
}

type Guest = {
  keyId: string
  address: string
  /** Одноразовый ключ последнего приветствия: им же подписывается отказ. */
  ephemeralPub: string
  line: SealedLine | null
  /**
   * Новая линия, пока гость не доказал её кадром. Приветствие идёт открыто, и записанное релеем
   * можно прислать ещё раз: живую линию оно не трогает.
   */
  offered: { line: SealedLine; welcome: Buffer } | null
  heardAt: number
  session: ShareSession
}

/** Сторона хозяина: кого пустить по ключу, живые линии гостей, отзыв посреди работы. */
export class HostLink {
  private readonly guests = new Map<string, Guest>()

  constructor(private readonly options: HostLinkOptions) {}

  isOnline(keyId: string): boolean {
    return this.guests.get(keyId)?.session.isReady ?? false
  }

  /** Канал к гостю: к исполнителю команд или к шлюзу его коннекторов. Гость пропал - null. */
  openTo(keyId: string, request: Record<string, unknown>): Channel | null {
    return this.guests.get(keyId)?.session.open(request) ?? null
  }

  /** Ключ встал на паузу, исчерпан или снова работает: гость узнаёт сейчас, а не из отказа. */
  tell(keyId: string): void {
    const guest = this.guests.get(keyId)

    if (guest?.line && guest.session.isReady) guest.session.tell()
  }

  receive(envelope: Envelope): void {
    if (envelope.counter === 0n) return this.greeted(envelope)

    const from = encodeAddress(envelope.from)

    // У одного компьютера может быть два ключа этого хозяина: чей кадр, скажет печать.
    for (const guest of this.guests.values()) {
      if (guest.address === from && this.openFor(guest, envelope)) return
    }
  }

  /** Релей потерял кадры этого адреса. */
  lost(from: Buffer): void {
    const address = encodeAddress(from)

    for (const guest of this.guests.values()) {
      if (guest.address === address && guest.line) guest.session.reintroduce()
    }
  }

  relayDown(): void {
    for (const guest of this.guests.values()) this.silence(guest)
  }

  tick(): void {
    const now = this.now()

    for (const guest of [...this.guests.values()]) {
      if (now - guest.heardAt > GONE_MS) {
        // Гость пропал надолго: его процессы у хозяина держать незачем.
        this.guests.delete(guest.keyId)
        guest.session.reset('guest-gone')
        this.options.onGuest(guest.keyId, null)
      } else if (guest.line && now - guest.heardAt > SILENCE_MS) this.silence(guest)
      else if (guest.line) guest.session.tick()
    }
  }

  /** Отпустить гостя сейчас: каналы закрыты до того, как он узнает, а потом - подписанное слово. */
  dismiss(keyId: string, reason: ShareRefusal): void {
    const guest = this.guests.get(keyId)

    if (!guest) return

    this.guests.delete(keyId)
    guest.session.reset(reason)
    this.refuse(guest, reason)
    this.options.onGuest(keyId, null)
  }

  /** Выход из IDE: у гостей каналы закрываются, а ключ остаётся годным. */
  dispose(): void {
    for (const guest of this.guests.values()) guest.session.reset('host-closed')

    this.guests.clear()
  }

  private greeted(envelope: Envelope) {
    const hello = parseGreeting(envelope.body)

    if (hello?.k !== 'hello' || hello.guest !== encodeAddress(envelope.from)) return

    const secret = this.options.book.secretOf(hello.keyId)

    // Без секрета ключа ответа нет вовсе: перебором не узнать даже, есть ли такой ключ.
    if (!secret || !this.isProven(hello, secret)) return

    const caller = {
      keyId: hello.keyId,
      address: hello.guest,
      ephemeralPub: hello.ephemeralPub,
    }

    if (hello.p !== SHARE_PROTOCOL) return this.refuse(caller, 'version')

    const refusal = this.options.book.admit(hello.keyId, hello.guest, hello.staticPub)

    if (refusal) return this.refuse(caller, refusal)

    this.welcome(hello, secret)
  }

  private isProven(hello: ShareHello, secret: Buffer): boolean {
    const proof = helloProof(secret, {
      keyId: hello.keyId,
      host: encodeAddress(this.options.address),
      guest: hello.guest,
      staticPub: hello.staticPub,
      ephemeralPub: hello.ephemeralPub,
    })

    return sameSecret(proof, Buffer.from(hello.proof, 'base64'))
  }

  private welcome(hello: ShareHello, secret: Buffer) {
    const guest = this.guests.get(hello.keyId) ?? this.newGuest(hello)

    if (guest.ephemeralPub === hello.ephemeralPub && (guest.offered || guest.line)) {
      // Повтор того же приветствия: ответ не дошёл. Доказанная линия на повтор не отвечает.
      if (guest.offered) this.options.post(guest.offered.welcome)

      return
    }

    const ephemeral = generateKeyPair()
    const keys = this.keysFor(hello, secret, ephemeral)

    if (!keys) return

    const host = encodeAddress(this.options.address)
    const peer = decodeAddress(hello.guest)
    const staticPub = exportPublic(this.options.identity.publicKey)
    const ephemeralPub = exportPublic(ephemeral.publicKey)
    const proof = welcomeProof(
      secret,
      { keyId: hello.keyId, host, guest: hello.guest, staticPub, ephemeralPub },
      hello.ephemeralPub,
    )
    const welcome = plainFrame(peer, this.options.address, {
      k: 'welcome',
      p: SHARE_PROTOCOL,
      keyId: hello.keyId,
      staticPub,
      ephemeralPub,
      proof: proof.toString('base64'),
    })

    guest.ephemeralPub = hello.ephemeralPub
    guest.offered = { line: new SealedLine('host', keys, this.options.address, peer), welcome }
    this.options.post(welcome)
  }

  private keysFor(hello: ShareHello, secret: Buffer, ephemeral: KeyPair): SessionKeys | null {
    const [staticKey, ephemeralKey] = [
      importPublic(hello.staticPub),
      importPublic(hello.ephemeralPub),
    ]

    return staticKey && ephemeralKey
      ? deriveSession({
          staticSecret: agree(this.options.identity.privateKey, staticKey),
          ephemeralSecret: agree(ephemeral.privateKey, ephemeralKey),
          qrSecret: secret,
          agentId: encodeAddress(this.options.address),
          deviceId: hello.guest,
          agentEphemeralPub: exportPublic(ephemeral.publicKey),
          deviceEphemeralPub: hello.ephemeralPub,
        })
      : null
  }

  /** true - кадр этого гостя, разобран. */
  private openFor(guest: Guest, envelope: Envelope): boolean {
    const known = guest.line?.open(envelope)

    if (known) {
      guest.heardAt = this.now()
      guest.session.receive(known)

      return true
    }

    const proved = guest.offered?.line.open(envelope)

    if (!proved || !guest.offered) return false

    guest.line = guest.offered.line
    guest.offered = null
    guest.heardAt = this.now()
    guest.session.lineUp()
    guest.session.receive(proved)

    return true
  }

  private newGuest(hello: ShareHello): Guest {
    const { keyId } = hello
    const guest: Guest = {
      keyId,
      address: hello.guest,
      ephemeralPub: '',
      line: null,
      offered: null,
      heardAt: this.now(),
      session: new ShareSession({
        side: 'host',
        self: this.options.self,
        transmit: (body) => !!guest.line && this.options.post(guest.line.seal(body)),
        onOpen: (channel, request) => this.options.onOpen(keyId, channel, request),
        onReady: (peer) => this.options.onGuest(keyId, peer),
        onReset: () => undefined,
        status: () => this.options.statusOf(keyId),
        ...(this.options.batchMs && { batchMs: this.options.batchMs }),
        ...(this.options.now && { now: this.options.now }),
      }),
    }

    this.guests.set(keyId, guest)

    return guest
  }

  private silence(guest: Guest) {
    if (!guest.line) return

    guest.line = null
    guest.offered = null
    guest.ephemeralPub = ''
    guest.session.lineDown()
    this.options.onGuest(guest.keyId, null)
  }

  private refuse(
    guest: { keyId: string; address: string; ephemeralPub: string },
    reason: ShareRefusal,
  ) {
    const secret = this.options.book.secretOf(guest.keyId)

    if (!secret) return

    const proof = refusedProof(
      secret,
      {
        keyId: guest.keyId,
        host: encodeAddress(this.options.address),
        guest: guest.address,
        guestEphemeralPub: guest.ephemeralPub,
      },
      reason,
    )

    this.options.post(
      plainFrame(decodeAddress(guest.address), this.options.address, {
        k: 'refused',
        keyId: guest.keyId,
        reason,
        proof: proof.toString('base64'),
      }),
    )
  }

  private now(): number {
    return this.options.now?.() ?? Date.now()
  }
}
