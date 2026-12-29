import { isRecord } from '@shared/records'

/** Записи копятся столько: частичный ответ модели - десятки строк в секунду, а релей считает кадры. */
export const BATCH_MS = 25

/** Тело одного кадра потока: с запасом под номер кадра и печать до потолка релея. */
export const BATCH_BYTES = 192 * 1024

export const MAX_CHANNELS = 128

const HEAD_BYTES = 9

const OPEN = 1
const DATA = 2
const END = 3
const CLOSE = 4
/** Начало просьбы, которая не влезла в одну запись: последний кусок несёт OPEN. */
const OPEN_PART = 5

type RecordKind = typeof OPEN | typeof DATA | typeof END | typeof CLOSE | typeof OPEN_PART

const PAYLOAD_BYTES = BATCH_BYTES - HEAD_BYTES

/** Просьба целиком: харнес гостя - мегабайты, но не больше. */
const REQUEST_MAX_BYTES = 16 * 1024 * 1024

/** Сколько данных связь держит, пока их некому слушать. */
const EARLY_MAX_BYTES = 96 * 1024 * 1024

export type ChannelClose = { reason: string; code: number | null }

export type ChannelEvents = {
  onData: (bytes: Buffer) => void
  /** Другая сторона больше не пишет (у процесса - закрытый stdin). */
  onEnd?: () => void
  onClose: (close: ChannelClose) => void
}

const record = (kind: RecordKind, channel: number, payload: Uint8Array): Buffer => {
  const head = Buffer.alloc(HEAD_BYTES)

  head.writeUInt8(kind, 0)
  head.writeUInt32BE(channel, 1)
  head.writeUInt32BE(payload.length, 5)

  return Buffer.concat([head, payload])
}

const json = (value: unknown): Buffer => Buffer.from(JSON.stringify(value), 'utf8')

const readJson = (bytes: Buffer): unknown => {
  try {
    return JSON.parse(bytes.toString('utf8')) as unknown
  } catch {
    return null
  }
}

const EMPTY = new Uint8Array(0)

/** Один канал: байты в обе стороны, как у сокета. После close молчит в обе стороны. */
export class Channel {
  private events: ChannelEvents | null = null
  private early: Buffer[] = []
  private earlyBytes = 0
  private earlyEnd = false
  private closed: ChannelClose | null = null
  private ended = false
  private readonly watchers: (() => void)[] = []

  constructor(
    readonly id: number,
    private readonly put: (kind: RecordKind, payload: Uint8Array) => void,
    private readonly gone: () => void,
    /** Сколько данных ждёт слушателей у всех каналов связи. */
    private readonly waiting: { bytes: number } = { bytes: 0 },
  ) {}

  get isOpen(): boolean {
    return this.closed === null
  }

  /** Слушать канал; пришедшее раньше слушателя отдаётся сразу и по порядку. */
  listen(events: ChannelEvents): void {
    this.events = events

    const early = this.early

    this.early = []
    this.waiting.bytes -= this.earlyBytes
    this.earlyBytes = 0
    for (const bytes of early) events.onData(bytes)
    if (this.earlyEnd) events.onEnd?.()
    if (this.closed) events.onClose(this.closed)
  }

  /** Прибрать своё, когда канал закроется; слушатель у канала один, а таких может быть несколько. */
  whenClosed(watcher: () => void): void {
    if (this.closed) watcher()
    else this.watchers.push(watcher)
  }

  write(bytes: Uint8Array): void {
    if (this.closed || this.ended) return

    for (let at = 0; at < bytes.length; at += PAYLOAD_BYTES) {
      this.put(DATA, bytes.subarray(at, at + PAYLOAD_BYTES))
    }
  }

  end(): void {
    if (this.closed || this.ended) return

    this.ended = true
    this.put(END, EMPTY)
  }

  close(close: ChannelClose = { reason: '', code: null }): void {
    if (this.closed) return

    this.put(CLOSE, json(close))
    this.finish(close)
  }

  /** Канал закрыт: другой стороной или вместе со связью. */
  finish(close: ChannelClose): void {
    if (this.closed) return

    this.closed = close
    this.early = []
    this.waiting.bytes -= this.earlyBytes
    this.earlyBytes = 0
    this.gone()
    this.events?.onClose(close)
    for (const watcher of this.watchers.splice(0)) watcher()
  }

  receive(bytes: Buffer): void {
    if (this.closed) return
    if (this.events) return this.events.onData(bytes)

    this.earlyBytes += bytes.length
    this.waiting.bytes += bytes.length
    // Слушателя всё нет, а данные идут: держать их без предела значило бы отдать другому свою память.
    if (this.waiting.bytes > EARLY_MAX_BYTES) this.close({ reason: 'too-big', code: null })
    else this.early.push(bytes)
  }

  receiveEnd(): void {
    if (this.events) this.events.onEnd?.()
    else this.earlyEnd = true
  }
}

export type ChannelsOptions = {
  side: 'host' | 'guest'
  /** Пачка записей - одним телом надёжного потока. */
  send: (body: Uint8Array) => void
  /** Другая сторона открыла канал: request - её JSON, проверяет его получатель. */
  onOpen: (channel: Channel, request: unknown) => void
  batchMs?: () => number
}

/**
 * Каналы внутри одной связи двух IDE: процесс агента, запрос к шлюзу коннекторов, исполнитель
 * Codex. Записи копятся BATCH_MS и уходят пачкой: у релея потолок - кадры в минуту на соединение, и
 * строка ответа на кадр исчерпала бы его двумя разговорами.
 */
export class Channels {
  private readonly channels = new Map<number, Channel>()
  /** Просьбы другой стороны, пришедшие ещё не целиком. */
  private readonly requests = new Map<number, { parts: Buffer[]; size: number }>()
  /** Гость открывает нечётные, хозяин чётные: номера не сталкиваются. */
  private nextId: number
  private batch: Buffer[] = []
  private batchBytes = 0
  private timer: NodeJS.Timeout | null = null
  private closed = false
  private readonly waiting = { bytes: 0 }

  constructor(private readonly options: ChannelsOptions) {
    this.nextId = options.side === 'guest' ? 1 : 2
  }

  /** Открыть канал; связь закрыта или каналов слишком много - null. */
  open(request: Record<string, unknown>): Channel | null {
    if (this.closed || this.channels.size >= MAX_CHANNELS) return null

    const id = this.nextId
    const body = json(request)
    let at = 0

    if (body.length > REQUEST_MAX_BYTES) return null

    this.nextId += 2
    for (; body.length - at > PAYLOAD_BYTES; at += PAYLOAD_BYTES) {
      this.put(OPEN_PART, id, body.subarray(at, at + PAYLOAD_BYTES))
    }
    this.put(OPEN, id, body.subarray(at))

    return this.add(id)
  }

  /** Разобрать пачку. Кривая запись - исключение: дальше потоку верить нельзя, связь рвёт владелец. */
  receive(body: Uint8Array): void {
    const bytes = Buffer.from(body.buffer, body.byteOffset, body.byteLength)
    let at = 0

    while (at < bytes.length) {
      if (bytes.length - at < HEAD_BYTES) throw new Error('share: a record is cut')

      const kind = bytes.readUInt8(at)
      const id = bytes.readUInt32BE(at + 1)
      const end = at + HEAD_BYTES + bytes.readUInt32BE(at + 5)

      if (end > bytes.length) throw new Error('share: a record is cut')

      this.take(kind, id, bytes.subarray(at + HEAD_BYTES, end))
      at = end
    }
  }

  /** Отдать накопленное сейчас, не дожидаясь такта. */
  flush(): void {
    if (this.timer) clearTimeout(this.timer)

    this.timer = null

    if (this.batch.length === 0) return

    const body = Buffer.concat(this.batch)

    this.batch = []
    this.batchBytes = 0
    this.options.send(body)
  }

  get size(): number {
    return this.channels.size
  }

  /** Закрыть все каналы с этой стороны и сказать об этом другой. */
  closeAll(close: ChannelClose): void {
    for (const channel of [...this.channels.values()]) channel.close(close)
    this.flush()
  }

  /** Связь кончилась насовсем: все каналы закрываются с этой причиной. */
  dispose(close: ChannelClose): void {
    if (this.closed) return

    this.flush()
    this.closed = true
    for (const channel of [...this.channels.values()]) channel.finish(close)
  }

  private take(kind: number, id: number, payload: Buffer) {
    if (kind === OPEN_PART) return this.keepRequest(id, payload)
    if (kind === OPEN) return this.opened(id, payload)

    // Канал уже закрыт с этой стороны, а другая ещё не знала: её последние записи - мимо.
    const channel = this.channels.get(id)

    if (kind === DATA) channel?.receive(payload)
    else if (kind === END) channel?.receiveEnd()
    else if (kind === CLOSE) channel?.finish(closeOf(readJson(payload)))
    else throw new Error(`share: unknown record ${kind}`)
  }

  private keepRequest(id: number, payload: Buffer) {
    const known = this.requests.get(id) ?? { parts: [], size: 0 }

    known.parts.push(Buffer.from(payload))
    known.size += payload.length
    this.requests.set(id, known)

    if (known.size > REQUEST_MAX_BYTES || this.requests.size > MAX_CHANNELS) {
      throw new Error('share: a request is too big')
    }
  }

  private opened(id: number, last: Buffer) {
    const payload = Buffer.concat([...(this.requests.get(id)?.parts ?? []), last])

    this.requests.delete(id)

    const theirs = this.options.side === 'host' ? id % 2 === 1 : id % 2 === 0

    if (!theirs || this.channels.has(id)) throw new Error('share: a channel id is not theirs')

    if (this.closed || this.channels.size >= MAX_CHANNELS) {
      this.put(CLOSE, id, json({ reason: 'too-many', code: null } satisfies ChannelClose))

      return
    }

    this.options.onOpen(this.add(id), readJson(payload))
  }

  private add(id: number): Channel {
    const channel = new Channel(
      id,
      (kind, payload) => this.put(kind, id, payload),
      () => this.channels.delete(id),
      this.waiting,
    )

    this.channels.set(id, channel)

    return channel
  }

  private put(kind: RecordKind, id: number, payload: Uint8Array) {
    if (this.closed) return

    const next = record(kind, id, payload)

    if (this.batchBytes > 0 && this.batchBytes + next.length > BATCH_BYTES) this.flush()

    this.batch.push(next)
    this.batchBytes += next.length

    if (this.batchBytes >= BATCH_BYTES) return this.flush()

    this.timer ??= setTimeout(() => this.flush(), this.options.batchMs?.() ?? BATCH_MS)
  }
}

const closeOf = (value: unknown): ChannelClose => ({
  reason: isRecord(value) && typeof value['reason'] === 'string' ? value['reason'] : '',
  code: isRecord(value) && typeof value['code'] === 'number' ? value['code'] : null,
})
