import { webcrypto } from 'node:crypto'

/**
 * Телефонный клиент amazing-claude-code (`mobile/link.ts`, `core/crypto.ts`, `core/frame.ts`),
 * написанный заново на WebCrypto и DataView, независимо от кода IDE: с ним тесты проходят
 * дорогу телефона до настоящего RemoteAgent и обратно.
 */

type Key = webcrypto.CryptoKey

const { subtle } = webcrypto

export const encoder = new TextEncoder()

export const b64 = (bytes: Uint8Array | ArrayBuffer) =>
  Buffer.from(bytes as Uint8Array).toString('base64')

export const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url')

export const fromB64url = (text: string) => new Uint8Array(Buffer.from(text, 'base64url'))

/** Конверт телефона - как core/frame.ts: DataView, счётчик big-endian. */
export const phoneFrame = (
  to: Uint8Array,
  from: Uint8Array,
  counter: bigint,
  body: Uint8Array,
  type = 1,
) => {
  const frame = new Uint8Array(42 + body.length)
  const view = new DataView(frame.buffer)

  view.setUint8(0, 1)
  view.setUint8(1, type)
  frame.set(to, 2)
  frame.set(from, 18)
  view.setBigUint64(34, counter, false)
  frame.set(body, 42)

  return frame
}

export type PhoneFrame = ReturnType<typeof readFrame>

export const readFrame = (raw: Uint8Array) => {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)

  return {
    type: view.getUint8(1),
    to: raw.slice(2, 18),
    from: raw.slice(18, 34),
    counter: view.getBigUint64(34, false),
    body: raw.slice(42),
  }
}

export const keyPair = () =>
  subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])

export const spki = async (key: Key) => b64(await subtle.exportKey('spki', key))

export const agree = async (privateKey: Key, pub: string) =>
  new Uint8Array(
    await subtle.deriveBits(
      {
        name: 'ECDH',
        public: await subtle.importKey(
          'spki',
          Buffer.from(pub, 'base64'),
          { name: 'ECDH', namedCurve: 'P-256' },
          true,
          [],
        ),
      },
      privateKey,
      256,
    ),
  )

export const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: string, bytes: number) =>
  new Uint8Array(
    await subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info: encoder.encode(info) },
      await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']),
      bytes * 8,
    ),
  )

export const mac = async (secret: Uint8Array, parts: string[]) =>
  new Uint8Array(
    await subtle.sign(
      'HMAC',
      await subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
      new Uint8Array(parts.flatMap((part) => [...encoder.encode(part), 0])),
    ),
  )

export const fingerprint = async (pub: string) =>
  Buffer.from(await subtle.digest('SHA-256', Buffer.from(pub, 'base64')))
    .subarray(0, 8)
    .toString('hex')
    .toUpperCase()
    .replace(/(.{4})(?!$)/g, '$1 ')

const nonce = (prefix: Uint8Array, counter: bigint) => {
  const out = new Uint8Array(12)

  out.set(prefix)
  new DataView(out.buffer).setBigUint64(4, counter, false)

  return out
}

export const aes = async (
  raw: Uint8Array,
  usage: 'encrypt' | 'decrypt',
  prefix: Uint8Array,
  counter: bigint,
  header: Uint8Array,
  data: Uint8Array,
) => {
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, [usage])
  const params = {
    name: 'AES-GCM',
    iv: nonce(prefix, counter),
    additionalData: header,
    tagLength: 128,
  }

  return new Uint8Array(
    usage === 'encrypt'
      ? await subtle.encrypt(params, key, data)
      : await subtle.decrypt(params, key, data),
  )
}

/** Ключи сессии телефона после переподключения - как resumeSession в core/crypto.ts. */
export const sessionKeys = async (input: {
  agentId: string
  deviceId: string
  staticKey: Key
  agentStaticPub: string
  resumeKey: Key
  resumePub: string
  agentEphemeralPub: string
}) => {
  const auth = await hkdf(
    new Uint8Array(0),
    await agree(input.staticKey, input.agentStaticPub),
    'acc/v1/auth',
    32,
  )
  const ikm = new Uint8Array([...(await agree(input.resumeKey, input.agentEphemeralPub)), ...auth])
  const salt = new Uint8Array(
    await subtle.digest(
      'SHA-256',
      encoder.encode(
        `${input.agentId}|${input.deviceId}|${input.agentEphemeralPub}|${input.resumePub}`,
      ),
    ),
  )

  return {
    fromAgent: await hkdf(salt, ikm, 'acc/v1/agent-to-device', 32),
    toAgent: await hkdf(salt, ikm, 'acc/v1/device-to-agent', 32),
    prefixFromAgent: await hkdf(salt, ikm, 'acc/v1/nonce-a2d', 4),
    prefixToAgent: await hkdf(salt, ikm, 'acc/v1/nonce-d2a', 4),
  }
}

/** Агент глазами телефона: предложить пару, принять её и обменяться кадрами. */
export type AgentSide = {
  startPairing: () => { url: string }
  approvePairing: () => void
  deliver: (frame: Uint8Array) => void
  /** Кадры, ушедшие от агента к устройствам (без сердцебиения). */
  take: () => PhoneFrame[]
}

/**
 * Телефон, прошедший пару по коду и переподключение без QR, - как это делает клиент ACC.
 * send печатает тело своими ключами, open открывает кадр агента.
 */
export const pairedPhone = async (agent: AgentSide) => {
  const offer = agent.startPairing()
  const [agentId = '', secretText = ''] = offer.url.split('#1.')[1]?.split('.') ?? []
  const phoneStatic = await keyPair()
  const phoneEphemeral = await keyPair()
  const staticPub = await spki(phoneStatic.publicKey)
  const ephemeralPub = await spki(phoneEphemeral.publicKey)
  const deviceId = b64url(webcrypto.getRandomValues(new Uint8Array(16)))
  const to = fromB64url(agentId)
  const from = fromB64url(deviceId)
  const plain = (body: object) => phoneFrame(to, from, 0n, encoder.encode(JSON.stringify(body)))
  const proof = await mac(fromB64url(secretText), [
    'acc-pair-v1',
    agentId,
    staticPub,
    ephemeralPub,
    deviceId,
  ])

  agent.deliver(
    plain({
      p: 1,
      k: 'pairInit',
      deviceId,
      label: 'Phone',
      staticPub,
      ephemeralPub,
      proof: b64(proof),
    }),
  )
  agent.approvePairing()

  const ack = JSON.parse(Buffer.from(agent.take()[0]?.body ?? []).toString()) as Record<
    string,
    string
  >
  const resume = await keyPair()
  const resumePub = await spki(resume.publicKey)

  agent.deliver(plain({ p: 1, k: 'sessionInit', deviceId, ephemeralPub: resumePub }))

  const sessionAck = JSON.parse(Buffer.from(agent.take()[0]?.body ?? []).toString()) as Record<
    string,
    string
  >
  const keys = await sessionKeys({
    agentId,
    deviceId,
    staticKey: phoneStatic.privateKey,
    agentStaticPub: ack['staticPub'] ?? '',
    resumeKey: resume.privateKey,
    resumePub,
    agentEphemeralPub: sessionAck['ephemeralPub'] ?? '',
  })
  let counter = 0n

  return {
    deviceId,
    /** Запечатать тело своими ключами и отдать агенту, как это делает релей. */
    send: async (body: object) => {
      counter += 1n

      const header = phoneFrame(to, from, counter, new Uint8Array(0))
      const sealed = await aes(
        keys.toAgent,
        'encrypt',
        keys.prefixToAgent,
        counter,
        header,
        encoder.encode(JSON.stringify(body)),
      )

      agent.deliver(phoneFrame(to, from, counter, sealed))
    },
    open: async (frame: PhoneFrame) =>
      JSON.parse(
        Buffer.from(
          await aes(
            keys.fromAgent,
            'decrypt',
            keys.prefixFromAgent,
            frame.counter,
            phoneFrame(frame.to, frame.from, frame.counter, new Uint8Array(0), frame.type),
            frame.body,
          ),
        ).toString(),
      ) as Record<string, unknown>,
  }
}
