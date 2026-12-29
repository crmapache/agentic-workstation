import { FRAME_CONTROL } from '@agentic-workstation/remote-protocol/frame'

import { RemoteOutbox } from '../../remote/link/outbox'
import type { SocketLike } from '../../remote/link/relay-link'
import { RelayLink } from '../../remote/link/relay-link'
import type { KeyPair } from '../../remote/wire/crypto'
import { claimProof } from '../../remote/wire/crypto'
import type { Envelope } from '../../remote/wire/frame'
import { FramePace } from './frame-pace'

export type ShareNodeOptions = {
  address: Buffer
  signing: KeyPair
  relayUrl: string
  createSocket: (url: string) => SocketLike
  onFrame: (envelope: Envelope) => void
  /** Релей потерял кадры этого адреса. */
  onLost: (from: Buffer) => void
  onUp: () => void
  onDown: () => void
}

/** Одна очередь на узел: порядок кадров держит надёжный поток, а не она. */
const LANE = 'share'

/** Эта IDE на релее как хозяин и как гость разом: одна линия на все ключи. */
export class ShareNode {
  private readonly outbox = new RemoteOutbox()
  private readonly link: RelayLink
  private readonly pace = new FramePace()
  private up = false

  constructor(private readonly options: ShareNodeOptions) {
    this.link = new RelayLink({
      address: options.address,
      relayUrl: options.relayUrl,
      prove: (challenge) => claimProof(options.signing, 'agent', options.address, challenge),
      outbox: this.outbox,
      onFrame: (envelope) => {
        if (envelope.type === FRAME_CONTROL) options.onLost(envelope.from)
        else options.onFrame(envelope)
      },
      onState: (state) => this.moved(state === 'connected'),
      createSocket: options.createSocket,
    })
  }

  start(): void {
    this.link.start()
  }

  stop(): void {
    this.link.stop()
    this.outbox.clear()
  }

  /** Кадр - релею; линии нет - false: копить нечего, поток повторит сам. */
  post(frame: Buffer): boolean {
    if (!this.up) return false

    this.pace.note()
    this.outbox.offer(LANE, { frame })
    this.link.flush(
      (_lane, outgoing) => ('frame' in outgoing ? outgoing.frame : null),
      () => null,
    )

    return true
  }

  /** Как долго сейчас копить записи каналам: чем больше кадров, тем дольше. */
  batchMs = (): number => this.pace.batchMs()

  tick(): void {
    this.link.checkAlive()
  }

  private moved(up: boolean) {
    if (this.up === up) return

    this.up = up
    // Кадры, не ушедшие в прежний сокет, запечатаны ключами, которых уже не будет.
    this.outbox.clear()
    if (up) this.options.onUp()
    else this.options.onDown()
  }
}
