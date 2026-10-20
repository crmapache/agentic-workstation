import { it, expect, describe } from 'vitest'

import { deviceProof, exportPublic, generateKeyPair } from '../wire/crypto'
import { allows, DENIED, soften, ALLOWED } from './commands'
import {
  forPhone,
  wantedBy,
  isOverview,
  pruneFacts,
  projectFact,
  PHONE_FILES_BUDGET,
} from './facts'
import { fitted, FRAME_BODY_BYTES } from './fit'
import { PER_MINUTE, RemoteLimits, MAX_MESSAGE_BYTES } from './limits'
import { offerUrl, PairingDesk, MAX_ATTEMPTS } from './pairing'
import { RemoteParts, mayArriveInParts } from './parts'

describe('белый список просьб телефона', () => {
  it('пускает только названное и никогда - запрещённое', () => {
    expect(allows('prompt')).toBe(true)
    expect(allows('permissionDecision')).toBe(true)
    expect(allows('setMode')).toBe(false)
    expect(allows('bash')).toBe(false)
    expect(allows('pluginInstall')).toBe(false)
    expect(allows('somethingNew')).toBe(false)
    expect([...ALLOWED].filter((type) => DENIED.has(type))).toEqual([])
  })

  it('«разрешать всегда» с телефона - только один раз', () => {
    expect(soften('permissionDecision', 'always')).toBe('once')
    expect(soften('permissionDecision', 'deny')).toBe('deny')
  })
})

describe('частота и вес', () => {
  it('сообщений - не больше своего числа в минуту, у каждого вида своё', () => {
    const limits = new RemoteLimits()
    const limit = PER_MINUTE['prompt'] ?? 0

    for (let index = 0; index < limit; index += 1)
      expect(limits.allow('d', 'prompt', 1000)).toBe(true)

    expect(limits.allow('d', 'prompt', 1000)).toBe(false)
    expect(limits.allow('d', 'stop', 1000)).toBe(true)
    expect(limits.allow('d', 'prompt', 1000 + 61_000)).toBe(true)
  })

  it('кадр тяжелее потолка не пускается вовсе', () => {
    expect(new RemoteLimits().allowBytes('d', MAX_MESSAGE_BYTES + 1)).toBe(false)
  })
})

describe('сообщение частями', () => {
  it('склеивается из кусков в любом порядке', () => {
    const parts = new RemoteParts(() => 0)

    expect(parts.take('d', { id: 'm1', i: 1, n: 2, d: 'world' }).kind).toBe('waiting')
    expect(parts.take('d', { id: 'm1', i: 0, n: 2, d: 'hello ' })).toEqual({
      kind: 'whole',
      text: 'hello world',
    })
  })

  it('кусок без полей и чужое число частей - отказ', () => {
    const parts = new RemoteParts(() => 0)

    expect(parts.take('d', { id: '../x', i: 0, n: 2, d: '' }).kind).toBe('refused')
    expect(parts.take('d', { id: 'm', i: 0, n: 99, d: '' }).kind).toBe('refused')
  })

  it('частями может прийти только сообщение', () => {
    expect(mayArriveInParts({ k: 'cmd', b: { type: 'prompt' } })).toBe(true)
    expect(mayArriveInParts({ k: 'cmd', b: { type: 'mcpAdd' } })).toBe(false)
    expect(mayArriveInParts({ k: 'subscribe' })).toBe(false)
  })
})

describe('факты проекта', () => {
  it('по белому списку и началу сообщения; init не факт', () => {
    expect(projectFact('{"type":"project","gitBranch":"main"}')).toBe('project')
    expect(projectFact('{"type":"init","cwd":"/home"}')).toBeNull()
    expect(isOverview('project')).toBe(true)
    expect(isOverview('files')).toBe(false)
  })

  it('разговор узнаётся по точному id, с кавычками', () => {
    expect(wantedBy('{"type":"status","sessionId":"main"}', 'main')).toBe(true)
    expect(wantedBy('{"type":"status","sessionId":"main-2"}', 'main')).toBe(false)
  })

  it('длинный список файлов - головой под бюджет', () => {
    const files = Array.from({ length: 5000 }, (_, index) => `src/file-${index}.ts`)
    const cut = JSON.parse(forPhone('files', JSON.stringify({ type: 'files', files }))) as {
      files: string[]
    }

    expect(cut.files.length).toBeLessThan(files.length)
    expect(JSON.stringify(cut).length).toBeLessThan(PHONE_FILES_BUDGET + 100)
  })

  it('память отправленного забывает тех, кому больше ничего не говорят', () => {
    const sent = new Map([
      ['a\0p\0project', '1'],
      ['b\0p\0project', '2'],
    ])

    pruneFacts(sent, new Set(['a']))
    expect([...sent.keys()]).toEqual(['a\0p\0project'])
  })
})

describe('кадр под телефон', () => {
  it('огромный текст режется и говорит об этом, а не пропадает', () => {
    const message = JSON.stringify({
      type: 'agent',
      sessionId: 's',
      event: { text: 'я'.repeat(300_000) },
    })
    const body = fitted('p-key', message)

    expect(body).not.toBeNull()
    expect(body!.length).toBeLessThanOrEqual(FRAME_BODY_BYTES)
    expect(body!.toString()).toContain('not shown on the phone')
    expect(body!.toString().startsWith('{"p":1,"k":"event","pj":"p-key","b":{')).toBe(true)
  })
})

describe('пара', () => {
  const identity = generateKeyPair()
  const device = { static: generateKeyPair(), ephemeral: generateKeyPair() }
  const init = (proof: string) => ({
    deviceId: 'dev',
    address: Buffer.alloc(16, 1),
    label: 'iPhone',
    staticPub: exportPublic(device.static.publicKey),
    ephemeralPub: exportPublic(device.ephemeral.publicKey),
    proof,
  })

  it('адрес кода: секрет после #, ключ отпечатком без пробелов', () => {
    expect(
      offerUrl('wss://relay.example/', 'agent', Buffer.alloc(16, 0), 'ABCD EF01 2345 6789'),
    ).toBe(
      `https://relay.example/p#1.agent.${Buffer.alloc(16, 0).toString('base64url')}.ABCDEF0123456789`,
    )
  })

  it('верное доказательство ставит устройство ждать человека и тратит код', () => {
    const desk = new PairingDesk()
    const { url } = desk.start('wss://relay.example', 'agent', identity)
    const secret = Buffer.from(url.split('#1.')[1]!.split('.')[1]!, 'base64url')
    const proof = deviceProof(
      secret,
      'agent',
      init('').staticPub,
      init('').ephemeralPub,
      'dev',
    ).toString('base64')

    expect(desk.take(init(proof), 'agent', identity)).toBe(true)
    expect(desk.pending()?.label).toBe('iPhone')
    expect(desk.current()).toBeNull()
    expect(desk.take(init(proof), 'agent', identity)).toBe(false)
  })

  it('серия неверных ответов сжигает код', () => {
    const desk = new PairingDesk()

    desk.start('wss://relay.example', 'agent', identity)

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1)
      desk.take(init('AAAA'), 'agent', identity)

    expect(desk.current()).toBeNull()
  })
})
