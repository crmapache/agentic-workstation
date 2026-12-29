/** Сколько байт может быть в пути без подтверждения: дальше очередь ждёт. */
export const WINDOW_BYTES = 4 * 1024 * 1024

/** Сколько всего держать неподтверждённого: больше - другая сторона пропала надолго. */
export const MAX_PENDING_BYTES = 64 * 1024 * 1024

/** Подтверждать не каждый кадр, а пачку: по числу или по объёму, остаток - по такту. */
export const ACK_FRAMES = 32

export const ACK_BYTES = 256 * 1024

/** Нет движения столько времени - потерян хвост, о котором другая сторона не знает. */
export const RESEND_MS = 5_000

export type StreamFrame =
  | { kind: 'data'; seq: number; body: Uint8Array }
  /** Принято всё до seq включительно. */
  | { kind: 'ack'; seq: number }
  /** Принято до seq, дальше дыра: повторить со следующего. */
  | { kind: 'gap'; seq: number }

/** overflow - неподтверждённого слишком много; protocol - подтверждают то, чего не слали. */
export type StreamFailure = 'overflow' | 'protocol'

export type ReliableStreamOptions = {
  /** Отдать кадр линии; false - линия не взяла, повторится после её возврата. */
  transmit: (frame: StreamFrame) => boolean
  /** Следующее тело, строго по порядку и ровно один раз. */
  deliver: (body: Uint8Array) => void
  onBroken: (failure: StreamFailure) => void
  now?: () => number
  windowBytes?: number
  maxPendingBytes?: number
}

type Pending = { seq: number; body: Uint8Array }

/**
 * Поток между двумя IDE без потерь и повторов поверх релея (ADR 0309). Телефону Remote Control
 * пропавший кусок ленты можно переспросить снимком, а здесь идут строки протокола агента:
 * потерянная строка вешает ход, повторённая - запускает команду дважды. Кадры нумеруются, хранятся
 * до подтверждения и после обрыва повторяются с первого неподтверждённого. Таймеров внутри нет:
 * tick зовёт владелец линии своим сердцебиением.
 */
export class ReliableStream {
  private readonly pending: Pending[] = []
  private pendingBytes = 0
  private inFlightBytes = 0
  private nextSeq = 1
  /** Последний номер, отданный этой линии. */
  private sent = 0
  /** Последний принятый по порядку номер. */
  private received = 0
  private heldFrames = 0
  private heldBytes = 0
  private ackDue = false
  private askedAfter = -1
  private progressAt = 0
  private online = false
  private broken = false

  constructor(private readonly options: ReliableStreamOptions) {}

  /** Сколько принято: это число говорят другой стороне, когда линия встаёт заново. */
  get receivedSeq(): number {
    return this.received
  }

  get isBroken(): boolean {
    return this.broken
  }

  /** Поставить тело в поток; false - поток сломан, тело не уйдёт. */
  send(body: Uint8Array): boolean {
    if (this.broken) return false

    this.pending.push({ seq: this.nextSeq, body })
    this.nextSeq += 1
    this.pendingBytes += body.length

    if (this.pendingBytes > (this.options.maxPendingBytes ?? MAX_PENDING_BYTES)) {
      this.fail('overflow')

      return false
    }

    this.pump()

    return true
  }

  /** Линия встала, другая сторона приняла peerReceived: остальное повторить. */
  resume(peerReceived: number): void {
    if (this.broken || !this.confirm(peerReceived)) return

    this.online = true
    this.askedAfter = -1
    this.rewind()
    this.pump()
  }

  /** Линии нет: кадры копятся до resume. */
  suspend(): void {
    this.online = false
  }

  take(frame: StreamFrame): void {
    if (this.broken) return
    if (frame.kind === 'data') return this.accept(frame.seq, frame.body)
    if (!this.confirm(frame.seq)) return
    if (frame.kind === 'gap') this.rewind()

    this.pump()
  }

  /** Такт владельца линии: остаток подтверждений и повтор потерянного хвоста. */
  tick(): void {
    if (this.broken || !this.online) return
    if (this.ackDue || this.heldFrames > 0) this.acknowledge()
    if (this.inFlightBytes === 0 || this.now() - this.progressAt < RESEND_MS) return

    this.rewind()
    this.pump()
  }

  private accept(seq: number, body: Uint8Array) {
    // Повтор уже принятого: другая сторона не видела подтверждения - сказать ещё раз.
    if (seq <= this.received) {
      this.ackDue = true

      return
    }

    if (seq > this.received + 1) {
      // Одна дыра - одна просьба: следом летят кадры, каждый из которых тоже «не тот».
      if (this.askedAfter !== this.received) {
        this.askedAfter = this.received
        this.options.transmit({ kind: 'gap', seq: this.received })
      }

      return
    }

    this.received = seq
    this.heldFrames += 1
    this.heldBytes += body.length

    if (this.heldFrames >= ACK_FRAMES || this.heldBytes >= ACK_BYTES) this.acknowledge()

    this.options.deliver(body)
  }

  private acknowledge() {
    if (!this.options.transmit({ kind: 'ack', seq: this.received })) return

    this.heldFrames = 0
    this.heldBytes = 0
    this.ackDue = false
  }

  /** Другая сторона приняла всё до seq. false - она подтверждает то, чего ей не слали. */
  private confirm(seq: number): boolean {
    if (!Number.isSafeInteger(seq) || seq < 0 || seq >= this.nextSeq) {
      this.fail('protocol')

      return false
    }

    for (let first = this.pending[0]; first && first.seq <= seq; first = this.pending[0]) {
      this.pending.shift()
      this.pendingBytes -= first.body.length

      if (first.seq <= this.sent) this.inFlightBytes -= first.body.length

      this.progressAt = this.now()
    }

    this.sent = Math.max(this.sent, seq)

    return true
  }

  /** Считать неподтверждённое не отправленным: следующий pump повторит его по порядку. */
  private rewind() {
    this.sent = (this.pending[0]?.seq ?? this.nextSeq) - 1
    this.inFlightBytes = 0
  }

  private pump() {
    const window = this.options.windowBytes ?? WINDOW_BYTES

    while (this.online && !this.broken) {
      const next = this.pending[this.sent + 1 - (this.pending[0]?.seq ?? 0)]

      if (!next) return
      // Один кадр больше окна всё равно уходит, иначе поток встал бы навсегда.
      if (this.inFlightBytes > 0 && this.inFlightBytes + next.body.length > window) return
      if (!this.options.transmit({ kind: 'data', seq: next.seq, body: next.body })) return
      if (this.inFlightBytes === 0) this.progressAt = this.now()

      this.sent = next.seq
      this.inFlightBytes += next.body.length
    }
  }

  private fail(failure: StreamFailure) {
    if (this.broken) return

    this.broken = true
    this.online = false
    this.pending.length = 0
    this.pendingBytes = 0
    this.inFlightBytes = 0
    this.options.onBroken(failure)
  }

  private now(): number {
    return this.options.now?.() ?? Date.now()
  }
}
