import type { Channel } from '../wire/channels'
import { SealedLine } from '../wire/sealed-line'
import type { ShareKey } from '../wire/share-key'
import type { ShareRefusal } from '../wire/share-proof'
import { helloProof, refusedProof, welcomeProof } from '../wire/share-proof'
import type { KeyPair } from '../../remote/wire/crypto'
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
import { GONE_MS, HELLO_MS, plainFrame, SILENCE_MS, HELLO_MAX_MS } from './share-line.constants'
import type { KeyStatus, ShareRefused, ShareWelcome } from './share-messages'
import { parseGreeting, SHARE_PROTOCOL } from './share-messages'
import { ShareSession } from './share-session'

/** calling - дозваниваемся; away - хозяин не отвечает (IDE закрыта, Mac спит); refused - не пустил. */
export type GuestLinkState =
  | { kind: 'calling' }
  | { kind: 'away' }
  | { kind: 'online'; host: { label: string; app: string }; status: KeyStatus }
  | { kind: 'refused'; reason: ShareRefusal }

export type GuestLinkOptions = {
  key: ShareKey
  address: Buffer
  identity: KeyPair
  self: { label: string; app: string }
  post: (frame: Buffer) => boolean
  /** Хозяин открыл канал к нам: запрос к шлюзу коннекторов, исполнитель команд. */
  onOpen: (channel: Channel, request: unknown) => void
  onState: (state: GuestLinkState) => void
  batchMs?: () => number
  now?: () => number
}

/** Сторона гостя: одна связь на один вставленный ключ. */
export class GuestLink {
  private readonly session: ShareSession
  private readonly host: Buffer
  private ephemeral: KeyPair = generateKeyPair()
  private line: SealedLine | null = null
  private current: GuestLinkState = { kind: 'calling' }
  private heardAt = 0
  private helloAt = 0
  private hellos = 0

  constructor(private readonly options: GuestLinkOptions) {
    this.host = decodeAddress(options.key.host)
    this.session = new ShareSession({
      side: 'guest',
      self: options.self,
      transmit: (body) => !!this.line && options.post(this.line.seal(body)),
      onOpen: options.onOpen,
      onReady: (host) => this.move({ kind: 'online', host, status: 'open' }),
      onStatus: (status) => {
        const { current } = this

        if (current.kind === 'online' && current.status !== status)
          this.move({ ...current, status })
      },
      ...(options.batchMs && { batchMs: options.batchMs }),
      onReset: () => undefined,
      ...(options.now && { now: options.now }),
    })
  }

  get state(): GuestLinkState {
    return this.current
  }

  get hostAddress(): Buffer {
    return this.host
  }

  /** Канал к хозяину; связи сейчас нет - null. */
  open(request: Record<string, unknown>): Channel | null {
    return this.session.isReady ? this.session.open(request) : null
  }

  /** Релей на связи: поздороваться. Отказ окончателен, пока человек не попросит снова. */
  call(): void {
    if (this.current.kind === 'refused') return

    this.hang()
    this.ephemeral = generateKeyPair()
    this.hellos = 0
    this.greet()
  }

  /** Человек просит попробовать ещё раз. */
  retry(): void {
    this.move({ kind: 'calling' })
    this.call()
  }

  relayDown(): void {
    this.hang()
    if (this.current.kind !== 'refused') this.move({ kind: 'calling' })
  }

  /** Кадр от хозяина; true - он был этой связи. */
  receive(envelope: Envelope): boolean {
    if (envelope.counter === 0n) return this.answered(envelope)

    const body = this.line?.open(envelope)

    if (!body) return false

    this.heardAt = this.now()
    this.session.receive(body)

    return true
  }

  lost(): void {
    if (this.line) this.session.reintroduce()
    else this.greet()
  }

  tick(): void {
    if (this.current.kind === 'refused') return

    const now = this.now()

    // Хозяин столько же ждёт гостя: процессов там больше нет, и вкладке ждать их незачем.
    if (this.session.isBusy && now - this.heardAt > GONE_MS) this.session.reset('host-gone')

    if (this.line) {
      if (now - this.heardAt <= SILENCE_MS) return this.session.tick()

      this.move({ kind: 'away' })

      return this.call()
    }

    if (now - this.helloAt < Math.min(HELLO_MS * 2 ** (this.hellos - 1), HELLO_MAX_MS)) return
    if (this.hellos >= 2) this.move({ kind: 'away' })

    this.greet()
  }

  /** Ключ убрали или IDE выходит: хозяин гасит работу сразу, а не когда ждать надоест. */
  dispose(): void {
    this.session.leave('guest-closed')
    this.line = null
  }

  private hang() {
    this.line = null
    this.session.lineDown()
  }

  private greet() {
    const { key, identity, address } = this.options
    const parties = {
      keyId: key.id,
      host: key.host,
      guest: encodeAddress(address),
      staticPub: exportPublic(identity.publicKey),
      ephemeralPub: exportPublic(this.ephemeral.publicKey),
    }

    this.helloAt = this.now()
    this.hellos += 1
    this.options.post(
      plainFrame(this.host, address, {
        k: 'hello',
        p: SHARE_PROTOCOL,
        keyId: parties.keyId,
        guest: parties.guest,
        staticPub: parties.staticPub,
        ephemeralPub: parties.ephemeralPub,
        proof: helloProof(key.secret, parties).toString('base64'),
      }),
    )
  }

  private answered(envelope: Envelope): boolean {
    const message = parseGreeting(envelope.body)

    if (!message || message.keyId !== this.options.key.id) return false
    if (!envelope.from.equals(this.host)) return false
    if (message.k === 'refused') this.refused(message)
    else if (message.k === 'welcome' && !this.line) this.welcomed(message)

    return true
  }

  private refused(message: ShareRefused) {
    const { key, address } = this.options
    const proof = refusedProof(
      key.secret,
      {
        keyId: key.id,
        host: key.host,
        guest: encodeAddress(address),
        guestEphemeralPub: exportPublic(this.ephemeral.publicKey),
      },
      message.reason,
    )

    if (!sameSecret(proof, Buffer.from(message.proof, 'base64'))) return

    this.line = null
    this.session.reset(message.reason)
    this.move({ kind: 'refused', reason: message.reason })
  }

  private welcomed(message: ShareWelcome) {
    const { key, address, identity } = this.options
    const guest = encodeAddress(address)
    const ephemeralPub = exportPublic(this.ephemeral.publicKey)
    const proof = welcomeProof(
      key.secret,
      {
        keyId: key.id,
        host: key.host,
        guest,
        staticPub: message.staticPub,
        ephemeralPub: message.ephemeralPub,
      },
      ephemeralPub,
    )
    const [staticKey, ephemeralKey] = [
      importPublic(message.staticPub),
      importPublic(message.ephemeralPub),
    ]

    if (!sameSecret(proof, Buffer.from(message.proof, 'base64'))) return
    if (!staticKey || !ephemeralKey) return

    const keys = deriveSession({
      staticSecret: agree(identity.privateKey, staticKey),
      ephemeralSecret: agree(this.ephemeral.privateKey, ephemeralKey),
      qrSecret: key.secret,
      agentId: key.host,
      deviceId: guest,
      agentEphemeralPub: message.ephemeralPub,
      deviceEphemeralPub: ephemeralPub,
    })

    this.line = new SealedLine('guest', keys, address, this.host)
    this.heardAt = this.now()
    this.session.lineUp()
  }

  private move(next: GuestLinkState) {
    const same =
      next.kind === this.current.kind && next.kind !== 'online' && next.kind !== 'refused'

    this.current = next
    if (!same) this.options.onState(next)
  }

  private now(): number {
    return this.options.now?.() ?? Date.now()
  }
}
