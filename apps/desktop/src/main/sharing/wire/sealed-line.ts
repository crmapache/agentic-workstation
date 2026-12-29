import { FRAME_SEALED } from '@agentic-workstation/remote-protocol/frame'
import { ReplayWindow } from '@agentic-workstation/remote-protocol/replay-window'

import type { SessionKeys } from '../../remote/wire/crypto'
import { open, seal } from '../../remote/wire/crypto'
import type { Envelope } from '../../remote/wire/frame'
import { headerOf, buildFrame } from '../../remote/wire/frame'

/** Хозяин - сторона «agent» вывода ключей, гость - «device». */
export type ShareSide = 'host' | 'guest'

/**
 * Шифрованная линия одного соединения: ключи, свой счётчик и окно повторов. Живёт только в памяти и
 * только до следующего рукопожатия: новый дозвон - новые ключи, и номер кадра никогда не встретит
 * старый ключ (правило GCM).
 */
export class SealedLine {
  private outgoing = 0n
  private readonly replay = new ReplayWindow()

  constructor(
    private readonly side: ShareSide,
    private readonly keys: SessionKeys,
    private readonly self: Buffer,
    private readonly peer: Buffer,
  ) {}

  /** Номер берётся здесь: два кадра с одним номером на одном ключе - взлом шифра. */
  seal(body: Uint8Array): Buffer {
    this.outgoing += 1n

    const [key, prefix] =
      this.side === 'host'
        ? [this.keys.toDevice, this.keys.noncePrefixToDevice]
        : [this.keys.toAgent, this.keys.noncePrefixToAgent]
    const header = headerOf(FRAME_SEALED, this.peer, this.self, this.outgoing)

    return buildFrame(
      FRAME_SEALED,
      this.peer,
      this.self,
      this.outgoing,
      seal(key, prefix, this.outgoing, header, body),
    )
  }

  /** Тело кадра; чужой, правленный в пути или повторённый - null. */
  open(envelope: Envelope): Buffer | null {
    if (envelope.type !== FRAME_SEALED || !envelope.from.equals(this.peer)) return null

    const [key, prefix] =
      this.side === 'host'
        ? [this.keys.toAgent, this.keys.noncePrefixToAgent]
        : [this.keys.toDevice, this.keys.noncePrefixToDevice]
    const header = headerOf(envelope.type, envelope.to, envelope.from, envelope.counter)
    const body = open(key, prefix, envelope.counter, header, envelope.body)

    // Окно повторов - после тега: выдуманный номер из открытого заголовка его не сдвинет.
    return body && this.replay.accept(envelope.counter) ? body : null
  }
}
