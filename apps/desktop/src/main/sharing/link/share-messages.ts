import { isRecord } from '@shared/records'

import { isAddress } from '@agentic-workstation/remote-protocol/frame'

import type { StreamFrame } from '../wire/reliable-stream'
import type { ShareRefusal } from '../wire/share-proof'
import { SHARE_REFUSALS } from '../wire/share-proof'

/** Версия связи двух IDE: другая - стороны не поймут друг друга, и гость узнаёт об этом словом. */
export const SHARE_PROTOCOL = 1

/** Открытые сообщения рукопожатия: до него ключей ещё нет, подлинность держит proof. */
export type ShareHello = {
  k: 'hello'
  p: number
  keyId: string
  guest: string
  staticPub: string
  ephemeralPub: string
  proof: string
}

export type ShareWelcome = {
  k: 'welcome'
  p: number
  keyId: string
  staticPub: string
  ephemeralPub: string
  proof: string
}

export type ShareRefused = { k: 'refused'; keyId: string; reason: ShareRefusal; proof: string }

export type ShareGreeting = ShareHello | ShareWelcome | ShareRefused

const isText = (value: unknown, max = 400): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max

export const encodeGreeting = (message: ShareGreeting): Buffer =>
  Buffer.from(JSON.stringify(message), 'utf8')

/** Разобрать открытое сообщение: прислать его может кто угодно, кривое - null. */
export const parseGreeting = (body: Buffer): ShareGreeting | null => {
  let value: unknown

  try {
    value = JSON.parse(body.toString('utf8'))
  } catch {
    return null
  }

  if (!isRecord(value) || !isText(value['keyId']) || !isText(value['proof'])) return null

  const { k, p, keyId, guest, staticPub, ephemeralPub, proof, reason } = value

  if (k === 'refused') {
    const known = SHARE_REFUSALS.find((one) => one === reason)

    return known ? { k, keyId, reason: known, proof } : null
  }

  if (typeof p !== 'number' || !isText(staticPub) || !isText(ephemeralPub)) return null
  if (k === 'welcome') return { k, p, keyId, staticPub, ephemeralPub, proof }
  if (k === 'hello' && isAddress(guest))
    return { k, p, keyId, guest, staticPub, ephemeralPub, proof }

  return null
}

/**
 * Первое слово на новых ключах: run - какая это жизнь стороны, seen - чью жизнь она помнит, received -
 * сколько из неё приняла. Перезапущенная сторона - новая жизнь: её каналов больше нет, и нумерация
 * начинается заново.
 */
export type ShareResume = {
  run: string
  seen: string | null
  received: number
  /** Как сторона себя зовёт: имя компьютера, для списка у хозяина. */
  label: string
  /** Версия IDE. */
  app: string
}

/** Работает ли ключ сейчас: связь жива и на паузе, и с исчерпанным потолком. */
export type KeyStatus = 'open' | 'paused' | 'spent'

const STATUSES: readonly KeyStatus[] = ['open', 'paused', 'spent']

export type SealedBody =
  StreamFrame | { kind: 'resume'; resume: ShareResume } | { kind: 'ping'; status: KeyStatus }

const CODES = { data: 1, ack: 2, gap: 3, resume: 4, ping: 5 } as const

/** Номер кадра - 6 байт: 2^48 кадров не кончатся, а число остаётся точным. */
const SEQ_BYTES = 6

export const encodeSealed = (message: SealedBody): Buffer => {
  if (message.kind === 'ping') {
    return Buffer.from([CODES.ping, STATUSES.indexOf(message.status)])
  }

  if (message.kind === 'resume') {
    return Buffer.concat([
      Buffer.from([CODES.resume]),
      Buffer.from(JSON.stringify(message.resume), 'utf8'),
    ])
  }

  const head = Buffer.alloc(1 + SEQ_BYTES)

  head.writeUInt8(CODES[message.kind], 0)
  head.writeUIntBE(message.seq, 1, SEQ_BYTES)

  return message.kind === 'data' ? Buffer.concat([head, message.body]) : head
}

const parseResume = (body: Buffer): ShareResume | null => {
  try {
    const value: unknown = JSON.parse(body.toString('utf8'))

    if (!isRecord(value)) return null

    const { run, seen, received, label, app } = value

    if (!isText(run) || (seen !== null && !isText(seen))) return null
    if (typeof received !== 'number' || !Number.isSafeInteger(received) || received < 0) return null

    return {
      run,
      seen,
      received,
      label: isText(label) ? label.slice(0, 100) : '',
      app: isText(app) ? app.slice(0, 40) : '',
    }
  } catch {
    return null
  }
}

export const parseSealed = (body: Buffer): SealedBody | null => {
  const code = body[0]

  if (code === CODES.ping) return { kind: 'ping', status: STATUSES[body[1] ?? 0] ?? 'open' }

  if (code === CODES.resume) {
    const resume = parseResume(body.subarray(1))

    return resume && { kind: 'resume', resume }
  }

  if (body.length < 1 + SEQ_BYTES) return null

  const seq = body.readUIntBE(1, SEQ_BYTES)

  if (code === CODES.data) return { kind: 'data', seq, body: body.subarray(1 + SEQ_BYTES) }
  if (code === CODES.ack) return { kind: 'ack', seq }
  if (code === CODES.gap) return { kind: 'gap', seq }

  return null
}
