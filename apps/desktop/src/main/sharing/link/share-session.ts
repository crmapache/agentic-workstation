import { randomUUID } from 'node:crypto'

import type { Channel } from '../wire/channels'
import { Channels } from '../wire/channels'
import { ReliableStream } from '../wire/reliable-stream'
import type { ShareSide } from '../wire/sealed-line'
import type { KeyStatus, SealedBody, ShareResume } from './share-messages'
import { parseSealed, encodeSealed } from './share-messages'

/** Стук, чтобы другая сторона знала, что линия жива, даже когда агент молчит. */
export const PING_MS = 15_000

export type ShareSessionOptions = {
  side: ShareSide
  self: { label: string; app: string }
  /** Запечатать и отдать линии; линии нет - false. */
  transmit: (body: Buffer) => boolean
  onOpen: (channel: Channel, request: unknown) => void
  /** Другая сторона назвалась и готова: каналы можно открывать. */
  onReady: (peer: { label: string; app: string }) => void
  /** Каналов прежней жизни больше нет: другая сторона перезапустилась или поток сломался. */
  onReset: (reason: string) => void
  /** Хозяин: работает ли ключ сейчас. */
  status?: () => KeyStatus
  /** Гость: что об этом сказал хозяин. */
  onStatus?: (status: KeyStatus) => void
  /** Как долго копить записи: релей считает кадры всех ключей этого компьютера вместе. */
  batchMs?: () => number
  now?: () => number
}

/**
 * Разговор двух IDE поверх сменяющихся линий: надёжный поток и каналы в нём переживают обрыв и
 * новое рукопожатие. Не переживают они только перезапуск другой стороны (процессов, к которым
 * вели каналы, больше нет) и поломку потока.
 */
export class ShareSession {
  private run = randomUUID()
  private peerRun: string | null = null
  private stream: ReliableStream
  private channels: Channels
  private ready = false
  private pingedAt = 0

  constructor(private readonly options: ShareSessionOptions) {
    this.stream = this.newStream()
    this.channels = this.newChannels()
  }

  /** Стороны узнали друг друга на этой линии. */
  get isReady(): boolean {
    return this.ready
  }

  open(request: Record<string, unknown>): Channel | null {
    return this.channels.open(request)
  }

  /** Есть ли что терять: открытые каналы. */
  get isBusy(): boolean {
    return this.channels.size > 0
  }

  /** Новая линия с новыми ключами: сказать, кто мы и сколько приняли. */
  lineUp(): void {
    this.ready = false
    this.stream.suspend()
    this.introduce()
  }

  lineDown(): void {
    this.ready = false
    this.stream.suspend()
  }

  /** Релей потерял кадры: повторить слово о себе, другая сторона дошлёт пропавшее. */
  reintroduce(): void {
    this.introduce()
  }

  receive(body: Buffer): void {
    const message = parseSealed(body)

    if (!message) return
    if (message.kind === 'ping') return this.options.onStatus?.(message.status)
    if (message.kind === 'resume') return this.resumed(message.resume)

    // До знакомства на этой линии кадры - из прошлой жизни: их номера совпали бы с новыми.
    if (this.ready) this.stream.take(message)
  }

  tick(): void {
    this.stream.tick()

    if (this.now() - this.pingedAt < PING_MS) return

    this.tell()
  }

  /** Стук сейчас: у хозяина ключ встал на паузу или снова работает. */
  tell(): void {
    this.pingedAt = this.now()
    this.transmit({ kind: 'ping', status: this.options.status?.() ?? 'open' })
  }

  /** Уйти по-хорошему: другая сторона узнаёт о каждом канале сейчас, а не когда ждать надоест. */
  leave(reason: string): void {
    this.channels.closeAll({ reason, code: null })
    this.reset(reason)
  }

  /** Закончить эту жизнь: каналы закрыты, следующая линия начнётся с чистого листа. */
  reset(reason: string): void {
    this.run = randomUUID()
    this.clear(reason)
  }

  /**
   * Каналы и нумерация - с начала, а своя жизнь прежняя: началась заново другая сторона. Новая жизнь
   * в ответ на новую заставила бы её начать снова, и так без конца.
   */
  private clear(reason: string) {
    this.channels.dispose({ reason, code: null })
    this.peerRun = null
    this.ready = false
    this.stream = this.newStream()
    this.channels = this.newChannels()
    this.options.onReset(reason)
  }

  private resumed(resume: ShareResume) {
    if (resume.run !== this.peerRun) {
      // Другая сторона началась заново: то, что было открыто с прежней, уже никуда не ведёт.
      if (this.peerRun !== null) this.clear('peer-restarted')

      this.peerRun = resume.run
      this.introduce()
    }

    // Она ещё не знает нашей нынешней жизни: её счёт - о прошлой. Наше слово уже в пути.
    if (resume.seen !== this.run) return

    this.stream.resume(resume.received)

    if (this.ready || this.stream.isBroken) return

    this.ready = true
    this.options.onReady({ label: resume.label, app: resume.app })
    if (this.options.status) this.tell()
  }

  private introduce() {
    this.transmit({
      kind: 'resume',
      resume: {
        run: this.run,
        seen: this.peerRun,
        received: this.stream.receivedSeq,
        ...this.options.self,
      },
    })
  }

  private transmit(message: SealedBody): boolean {
    return this.options.transmit(encodeSealed(message))
  }

  private newStream(): ReliableStream {
    const stream: ReliableStream = new ReliableStream({
      transmit: (frame) => this.transmit(frame),
      deliver: (body) => {
        // Поток прежней жизни мог дослать кадр уже после reset.
        if (this.stream !== stream) return

        try {
          this.channels.receive(body)
        } catch (error) {
          console.warn('[sharing] запись канала не разобралась - связь начинается заново', error)
          this.restart('protocol')
        }
      },
      onBroken: (failure) => {
        if (this.stream === stream) this.restart(failure)
      },
      ...(this.options.now && { now: this.options.now }),
    })

    return stream
  }

  private newChannels(): Channels {
    return new Channels({
      side: this.options.side,
      send: (body) => void this.stream.send(body),
      onOpen: this.options.onOpen,
      ...(this.options.batchMs && { batchMs: this.options.batchMs }),
    })
  }

  private restart(reason: string) {
    this.reset(reason)
    this.introduce()
  }

  private now(): number {
    return this.options.now?.() ?? Date.now()
  }
}
