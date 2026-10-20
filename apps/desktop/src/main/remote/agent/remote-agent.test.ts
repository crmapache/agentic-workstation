import { webcrypto } from 'node:crypto'

import { it, expect, describe } from 'vitest'

import {
  aes,
  b64,
  mac,
  spki,
  b64url,
  encoder,
  keyPair,
  readFrame,
  fromB64url,
  phoneFrame,
  fingerprint,
  sessionKeys,
} from '../__fixtures__/webcrypto-phone'
import type { SocketLike } from '../link/relay-link'
import type { StoredRemote } from '../store/remote-state'
import { RemoteStore } from '../store/remote-store'
import type { JsonFile } from '../../storage/json-file'
import { RemoteAgent } from './remote-agent'

/**
 * Вся дорога от телефона до IDE и обратно, как её проходит телефонный клиент
 * amazing-claude-code: телефон на WebCrypto (`__fixtures__/webcrypto-phone.ts`) говорит с
 * настоящим RemoteAgent через подделку сокета релея.
 */

const memoryFile = () =>
  ({
    read: () => Promise.resolve(null),
    write: () => Promise.resolve(),
  }) as unknown as JsonFile<StoredRemote>
const memoryVault = {
  available: () => true,
  seal: (plain: Buffer) => plain.toString('base64'),
  open: (sealed: string) => Buffer.from(sealed, 'base64'),
}

const setup = async () => {
  const sent: Uint8Array[] = []
  const handled: { deviceId: string; payload: Record<string, unknown> }[] = []
  const socket: SocketLike & { readyState: number } = {
    binaryType: '',
    readyState: 0,
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (data) => sent.push(new Uint8Array(data)),
    close: () => undefined,
  }
  const store = await RemoteStore.load(memoryFile(), memoryVault)
  const agent = new RemoteAgent(
    {
      store,
      conversations: { conversations: () => [], held: () => [] },
      createSocket: () => socket,
      relayUrl: () => 'wss://relay.example',
      label: () => 'Amazing IDE on test',
      onView: () => undefined,
    },
    {
      handle: (deviceId, payload) => handled.push({ deviceId, payload }),
      conversation: () => undefined,
      inventoryChanged: () => undefined,
      push: () => undefined,
      startedAgain: () => undefined,
      forgotten: () => undefined,
    },
  )

  agent.start()
  socket.readyState = 1
  socket.onopen?.({})

  const deliver = (frame: Uint8Array) => socket.onmessage?.({ data: frame.slice().buffer })
  const take = () =>
    sent
      .splice(0)
      .map(readFrame)
      .filter((frame) => frame.to.length === 16 && frame.body.length > 0)

  return { agent, store, deliver, take, handled }
}

describe('телефон ACC и IDE: пара, переподключение, печать, отзыв', () => {
  it('проходят всю дорогу так же, как с плагином', async () => {
    const { agent, deliver, take, handled } = await setup()
    const offer = agent.startPairing()
    const [agentId = '', secretText = '', printInCode = ''] = offer.url.split('#1.')[1]!.split('.')
    const secret = fromB64url(secretText)
    const phoneStatic = await keyPair()
    const phoneEphemeral = await keyPair()
    const staticPub = await spki(phoneStatic.publicKey)
    const ephemeralPub = await spki(phoneEphemeral.publicKey)
    const deviceId = b64url(webcrypto.getRandomValues(new Uint8Array(16)))
    const to = fromB64url(agentId)
    const from = fromB64url(deviceId)
    const plain = (body: object) => phoneFrame(to, from, 0n, encoder.encode(JSON.stringify(body)))

    // Пара: доказательство, что телефон видел код.
    const proof = await mac(secret, ['acc-pair-v1', agentId, staticPub, ephemeralPub, deviceId])

    deliver(
      plain({
        p: 1,
        k: 'pairInit',
        deviceId,
        label: 'Test phone',
        staticPub,
        ephemeralPub,
        proof: b64(proof),
      }),
    )
    expect(agent.pendingPairing()).toMatchObject({
      deviceId,
      label: 'Test phone',
      fingerprint: await fingerprint(staticPub),
    })

    agent.approvePairing()

    const ack = JSON.parse(Buffer.from(take()[0]!.body).toString()) as Record<string, string>

    expect(ack['k']).toBe('pairAck')
    expect((await fingerprint(ack['staticPub']!)).replaceAll(' ', '')).toBe(printInCode)
    expect(
      b64(
        await mac(secret, [
          'acc-pair-ack-v1',
          agentId,
          deviceId,
          ack['staticPub']!,
          ack['ephemeralPub']!,
        ]),
      ),
    ).toBe(ack['proof'])

    // Переподключение без QR: свежие эфемерные ключи, за которые ручается долгий.
    const resumeKeys = await keyPair()
    const resumePub = await spki(resumeKeys.publicKey)

    deliver(plain({ p: 1, k: 'sessionInit', deviceId, ephemeralPub: resumePub }))

    const sessionAck = JSON.parse(Buffer.from(take()[0]!.body).toString()) as Record<string, string>

    expect(sessionAck).toMatchObject({ k: 'sessionAck', for: resumePub })

    const keys = await sessionKeys({
      agentId,
      deviceId,
      staticKey: phoneStatic.privateKey,
      agentStaticPub: ack['staticPub']!,
      resumeKey: resumeKeys.privateKey,
      resumePub,
      agentEphemeralPub: sessionAck['ephemeralPub']!,
    })
    const sealedFrame = async (counter: bigint, body: object) => {
      const header = phoneFrame(to, from, counter, new Uint8Array(0))
      const sealed = await aes(
        keys.toAgent,
        'encrypt',
        keys.prefixToAgent,
        counter,
        header,
        encoder.encode(JSON.stringify(body)),
      )

      return phoneFrame(to, from, counter, sealed)
    }
    const opened = async (frame: ReturnType<typeof readFrame>) =>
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
      ) as Record<string, unknown>

    // Запечатанный стук телефона доходит наверх ровно один раз, повтор - отбрасывается.
    const knock = await sealedFrame(1n, { p: 1, k: 'inventory' })

    deliver(knock)
    deliver(knock)
    expect(handled).toEqual([{ deviceId, payload: { p: 1, k: 'inventory' } }])

    // Ответ IDE телефон открывает своими ключами.
    agent.reply(deviceId, { k: 'inventory', projects: [] })
    expect(await opened(take()[0]!)).toMatchObject({ p: 1, k: 'inventory', projects: [] })

    // Отзыв: запечатанное «отпустили» на линии и открытое - вернувшемуся.
    agent.revoke(deviceId)
    expect(await opened(take()[0]!)).toMatchObject({ k: 'revoked' })

    deliver(plain({ p: 1, k: 'sessionInit', deviceId, ephemeralPub: resumePub }))
    expect(JSON.parse(Buffer.from(take()[0]!.body).toString())).toMatchObject({ k: 'revoked' })
    agent.stop()
  })

  it('незнакомцу не отвечают, кадр под чужими ключами просит новые', async () => {
    const { agent, deliver, take, store } = await setup()
    const stranger = webcrypto.getRandomValues(new Uint8Array(16))
    const to = new Uint8Array(Buffer.from(store.agentId(), 'base64url'))

    deliver(
      phoneFrame(
        to,
        stranger,
        0n,
        encoder.encode(JSON.stringify({ p: 1, k: 'sessionInit', ephemeralPub: 'x' })),
      ),
    )
    deliver(phoneFrame(to, stranger, 5n, new Uint8Array(40)))
    expect(take()).toEqual([])
    agent.stop()
  })
})
