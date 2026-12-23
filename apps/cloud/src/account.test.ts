import { it, expect, describe } from 'vitest'

import type {
  DeviceInfo,
  PairStatus,
  AccountInfo,
  PairStartResponse,
  SignInCheckResponse,
} from '@agentic-workstation/cloud-protocol/account-api'
import type { PullResponse, PushResponse } from '@agentic-workstation/cloud-protocol/api'
import { deviceOf } from '@agentic-workstation/cloud-protocol/node-account'
import {
  pairNumber,
  sealForPair,
  openFromPair,
  newPairSecret,
  pairCommitment,
} from '@agentic-workstation/cloud-protocol/node-pairing'
import type { SigningPair } from '@agentic-workstation/cloud-protocol/node-signer'

import { plainName } from './mail.ts'
import { fresh, laptop, stranger, useCloud } from './__fixtures__/cloud-harness.ts'

const cloud = useCloud()
const { call, start, state } = cloud

const EMAIL = 'max@example.com'
const mac = deviceOf(Buffer.alloc(32, 7))
const windows = deviceOf(Buffer.alloc(32, 8))
const macInfo: DeviceInfo = { name: 'MacBook Pro', platform: 'mac', app: '0.2.0' }
const windowsInfo: DeviceInfo = { name: 'Windows desktop', platform: 'windows', app: '0.2.0' }

const ask = (device: SigningPair, email = EMAIL, info = macInfo) =>
  call(device, 'POST', '/v1/sign-in/code', { email, device: info })

const check = (device: SigningPair, code: string, email = EMAIL) =>
  call<SignInCheckResponse>(device, 'POST', '/v1/sign-in/check', { email, code })

/** Войти по коду из письма: жетон входа и аккаунт почты. */
const signIn = async (device: SigningPair, email = EMAIL, info = macInfo) => {
  await ask(device, email, info)

  const { json } = await check(device, state.letters.at(-1)?.code ?? '', email)

  if (!json.ok) throw new Error('вход не открылся')

  return json
}

const claim = (account: SigningPair, device: SigningPair, session: string, info = macInfo) =>
  call<AccountInfo>(account, 'POST', '/v1/account/claim', { session, device: info }, { device })

const infoOf = (account: SigningPair, device: SigningPair) =>
  call<AccountInfo>(account, 'GET', '/v1/account', undefined, { device })

const pull = (account: SigningPair, device?: SigningPair, query = 'since=0&wait=0') =>
  call<PullResponse>(account, 'GET', `/v1/pull?${query}`, undefined, device ? { device } : {})

/** Аккаунт с почтой и одним компьютером. */
const settle = async () => {
  const { session } = await signIn(mac)

  await claim(laptop, mac, session)
}

describe('вход по коду из письма', () => {
  it('код приходит письмом, верный открывает вход, почта новая - аккаунта нет', async () => {
    await start()

    expect((await ask(mac, '  Max@Example.com ')).json).toMatchObject({ ok: true })
    expect(state.letters).toEqual([
      { to: EMAIL, code: expect.stringMatching(/^\d{6}$/) as string, from: 'MacBook Pro' },
    ])
    expect((await check(mac, state.letters[0]?.code ?? '')).json).toMatchObject({
      ok: true,
      account: null,
    })
  })

  it('пять ошибок гасят код, верный после них не подходит', async () => {
    await start()
    await ask(mac)

    const code = state.letters[0]?.code ?? ''
    const wrong = code === '000000' ? '000001' : '000000'

    for (const triesLeft of [4, 3, 2, 1, 0])
      expect((await check(mac, wrong)).json).toEqual({ ok: false, triesLeft })

    expect((await check(mac, code)).json).toEqual({ ok: false, triesLeft: 0 })
  })

  it('код одноразовый, живёт десять минут и годится только своему компьютеру', async () => {
    await start()
    await ask(mac)

    const code = state.letters[0]?.code ?? ''

    expect((await check(windows, code)).json).toEqual({ ok: false, triesLeft: 0 })
    expect((await check(mac, code)).json.ok).toBe(true)
    expect((await check(mac, code)).json.ok).toBe(false)

    state.ahead = 60_000
    await ask(mac)
    state.ahead += 10 * 60_000 + 1
    expect((await check(mac, state.letters[1]?.code ?? '')).json.ok).toBe(false)
  })

  it('чаще положенного письма не уходят, ответ одинаков для любого адреса', async () => {
    await start({ lettersPerHour: 3 })
    await settle()

    expect(await ask(mac)).toMatchObject({ status: 200, json: { ok: true } })
    // Письмо сразу за непрочитанным - рано.
    expect(await ask(mac)).toMatchObject({ status: 429, json: { error: 'rate-limited' } })
    state.ahead = 60_000
    expect(await ask(mac)).toMatchObject({ status: 200, json: { ok: true } })
    state.ahead += 60_000
    expect((await ask(mac)).status).toBe(429)
    expect((await ask(mac, 'other@example.com')).status).toBe(429)
  })

  it('письмо не ушло - отказ, и просить снова можно сразу', async () => {
    await start()
    state.mailFails = true
    expect((await ask(mac)).status).toBe(503)
    state.mailFails = false
    expect((await ask(mac)).status).toBe(200)
  })

  it('не почта - отказ; чужая разметка в имени компьютера до письма не доезжает', async () => {
    await start()

    for (const email of ['max', 'max@home', 'a b@example.com', `${'a'.repeat(250)}@example.com`])
      expect((await ask(mac, email)).status).toBe(400)

    expect(plainName('Max’s Mac (work) https://evil.example [жми](сюда)')).toBe(
      'Max’s Mac (work) https evil example жми',
    )
    expect(plainName('***')).toBe('a computer')
  })
})

describe('аккаунт и компьютеры', () => {
  it('первый вход привязывает ключ к почте, компьютер в списке, место посчитано', async () => {
    await start()

    const { session } = await signIn(mac)
    const claimed = await claim(laptop, mac, session)

    expect(claimed).toMatchObject({
      status: 200,
      json: {
        email: EMAIL,
        olderSeenAt: null,
        devices: [{ ...macInfo, key: mac.publicKey, isHere: true }],
        usage: { records: 0, files: 0, artifacts: 0, reserved: 0 },
      },
    })
    // Вход одноразовый, а почта теперь знает свой аккаунт.
    expect((await claim(laptop, mac, session)).json.error).toBe('signed-out')
    state.ahead = 60_000
    expect((await signIn(windows)).account).toBe(laptop.publicKey)
  })

  it('чужим ключом почту не занять; вход другого компьютера не годится', async () => {
    await start()
    await settle()

    const { session } = await signIn(windows)

    expect(await claim(stranger, windows, session)).toMatchObject({
      status: 409,
      json: { error: 'email-taken' },
    })
    expect((await claim(laptop, mac, session)).json.error).toBe('signed-out')
    expect((await claim(laptop, windows, session, windowsInfo)).json.devices).toHaveLength(2)
  })

  it('прежняя версия без ключа устройства работает и видна отдельной строкой', async () => {
    await start()
    await settle()

    expect(
      (await call<PushResponse>(laptop, 'POST', '/v1/push', { records: fresh(laptop, 1, 1) }))
        .status,
    ).toBe(200)
    expect((await infoOf(laptop, mac)).json.olderSeenAt).toBeGreaterThan(0)
    // Обновилась - назвалась сама, без письма.
    expect(
      (
        await call<AccountInfo>(
          laptop,
          'POST',
          '/v1/devices/hello',
          { device: windowsInfo },
          { device: windows },
        )
      ).json.devices.map((device) => device.name),
    ).toEqual(['MacBook Pro', 'Windows desktop'])
  })

  it('убранный компьютер получает отказ сразу и под новым ключом не вернётся', async () => {
    await start()
    await settle()
    await call(laptop, 'POST', '/v1/devices/hello', { device: windowsInfo }, { device: windows })

    const { rev } = (await pull(laptop, windows)).json
    const waiting = pull(laptop, windows, `since=${rev}&wait=20`)

    await new Promise((resolve) => setTimeout(resolve, 60))

    const left = await call<AccountInfo>(
      laptop,
      'POST',
      '/v1/devices/remove',
      { key: windows.publicKey },
      { device: mac },
    )

    expect(left.json.devices.map((device) => device.name)).toEqual(['MacBook Pro'])
    expect(await waiting).toMatchObject({ status: 403, json: { error: 'device-removed' } })

    const disguised = deviceOf(Buffer.alloc(32, 9))

    expect((await pull(laptop, disguised)).json.error).toBe('device-unknown')
    expect((await pull(laptop)).json.error).toBe('device-unknown')
    expect((await pull(laptop, mac)).status).toBe(200)

    // А хозяин почты вернёт его входом.
    const { session } = await signIn(windows, EMAIL, windowsInfo)

    expect((await claim(laptop, windows, session, windowsInfo)).status).toBe(200)
    expect((await pull(laptop, windows)).status).toBe(200)
  })

  it('выход со своего компьютера не делает аккаунт строгим', async () => {
    await start()
    await settle()
    await call(laptop, 'POST', '/v1/devices/remove', { key: mac.publicKey }, { device: mac })

    expect((await pull(laptop, mac)).json.error).toBe('device-removed')
    expect((await pull(laptop, windows)).status).toBe(200)
  })

  it('кривая подпись устройства - отказ, а не «прежняя версия»', async () => {
    await start()

    const forged = { publicKey: mac.publicKey, signingKey: windows.signingKey }

    expect((await pull(laptop, forged)).json.error).toBe('bad-signature')
  })

  it('удалённый аккаунт пуст, и старый компьютер назад его не зальёт', async () => {
    await start()
    await settle()
    await call(laptop, 'POST', '/v1/push', { records: fresh(laptop, 1, 3) }, { device: mac })
    await cloud.putPart(laptop, 'file-0001.0', Buffer.from('шифр'))
    expect((await call(laptop, 'POST', '/v1/account/delete', {}, { device: mac })).status).toBe(200)

    expect(cloud.accountCount()).toBe(0)
    expect(cloud.partFiles()).toEqual([])
    expect(await call(laptop, 'POST', '/v1/push', { records: fresh(laptop, 1, 3) })).toMatchObject({
      status: 410,
      json: { error: 'account-deleted' },
    })
    expect((await pull(laptop, mac)).json.error).toBe('account-deleted')

    // Почта свободна: новый аккаунт на ней - с новым ключом.
    state.ahead = 60_000

    const { session, account } = await signIn(mac)

    expect(account).toBeNull()
    expect((await claim(laptop, mac, session)).json.error).toBe('account-deleted')
    expect((await claim(stranger, mac, session)).status).toBe(200)
  })
})

describe('ключ для нового компьютера', () => {
  it('число одно на двух экранах, «да» отдаёт ключ и впускает компьютер', async () => {
    await start()
    await settle()

    const { session, account } = await signIn(windows, EMAIL, windowsInfo)
    const joining = newPairSecret()
    const joiningHalf = { key: joining.key, nonce: joining.nonce }
    const waiting = pull(laptop, mac, 'since=0&wait=20&pairing=')

    await new Promise((resolve) => setTimeout(resolve, 60))

    const { id } = (
      await call<PairStartResponse>(windows, 'POST', '/v1/pair', {
        session,
        commitment: pairCommitment(joiningHalf),
        device: windowsInfo,
      })
    ).json
    const news = (await waiting).json

    expect(news.pairing).toMatchObject({ id, device: windowsInfo, revealed: null })

    // До ответа другого компьютера обязательство не открыть.
    expect((await call(windows, 'POST', '/v1/pair/reveal', { id, ...joiningHalf })).status).toBe(
      400,
    )

    const trusted = newPairSecret()
    const trustedHalf = { key: trusted.key, nonce: trusted.nonce }
    const answered = call<PairStatus>(windows, 'GET', `/v1/pair?id=${id}&wait=20`)

    await call(laptop, 'POST', '/v1/pair/offer', { id, ...trustedHalf }, { device: mac })

    expect((await answered).json).toEqual({
      state: 'offered',
      offer: { ...trustedHalf, from: 'MacBook Pro' },
    })
    await call(windows, 'POST', '/v1/pair/reveal', { id, ...joiningHalf })

    const seen = (await pull(laptop, mac, `since=0&wait=20&pairing=${news.pairingStamp ?? ''}`))
      .json.pairing

    expect(seen?.revealed).toEqual(joiningHalf)
    expect(pairCommitment(seen?.revealed ?? trustedHalf)).toBe(seen?.commitment)

    const transcript = { joining: joiningHalf, trusted: trustedHalf, account: account ?? '' }

    expect(pairNumber(transcript)).toMatch(/^\d{6}$/)

    const sealed = sealForPair(laptop.secret, trusted, transcript)

    await call(laptop, 'POST', '/v1/pair/answer', { id, sealed }, { device: mac })

    const done = (await call<PairStatus>(windows, 'GET', `/v1/pair?id=${id}&seen=offered&wait=5`))
      .json

    if (done.state !== 'allowed') throw new Error(done.state)

    expect(openFromPair(done.sealed, joining, transcript)?.equals(laptop.secret)).toBe(true)
    expect((await infoOf(laptop, windows)).json.devices).toHaveLength(2)
  })

  it('«нет» доходит до нового компьютера; чужой просьбы и прежней IDE она не касается', async () => {
    await start()
    await settle()

    const { session } = await signIn(windows, EMAIL, windowsInfo)
    const { id } = (
      await call<PairStartResponse>(windows, 'POST', '/v1/pair', {
        session,
        commitment: pairCommitment(newPairSecret()),
        device: windowsInfo,
      })
    ).json

    expect((await pull(laptop, undefined, 'since=0&wait=0&pairing=')).json.pairing).toBeUndefined()
    expect(
      (await call(stranger, 'POST', '/v1/pair/answer', { id, sealed: null }, { device: mac })).json
        .error,
    ).toBe('device-unknown')
    await call(laptop, 'POST', '/v1/pair/answer', { id, sealed: null }, { device: mac })
    expect((await call<PairStatus>(windows, 'GET', `/v1/pair?id=${id}`)).json).toEqual({
      state: 'denied',
    })
    expect((await call<PairStatus>(mac, 'GET', `/v1/pair?id=${id}`)).json).toEqual({
      state: 'expired',
    })
  })
})

describe('место аккаунта', () => {
  const put = (id: string, size: number) => cloud.putPart(laptop, id, Buffer.alloc(size, 1))
  const reserve = (file: string, bytes: number) =>
    call(laptop, 'POST', '/v1/reserve', { file, bytes }, { device: mac })

  it('файл занимает место целиком до первой части, части второй раз не считаются', async () => {
    await start({ maxAccountBytes: 3000, coreReserveBytes: 1000 })
    await settle()

    expect((await reserve('file-0001', 1500)).status).toBe(200)
    expect((await reserve('file-0002', 600)).json.error).toBe('account-full')
    expect((await put('file-0001.0', 900)).status).toBe(200)
    expect((await infoOf(laptop, mac)).json.usage).toMatchObject({ files: 900, reserved: 600 })
    expect((await put('file-0001.1', 600)).status).toBe(200)
    expect((await infoOf(laptop, mac)).json.usage).toMatchObject({ files: 1500, reserved: 0 })
    expect((await reserve('file-0002', 500)).status).toBe(200)
  })

  it('не догрузился в срок - место возвращается вместе с его частями', async () => {
    await start({ maxAccountBytes: 3000, coreReserveBytes: 1000 })
    await settle()
    await reserve('file-0001', 2000)
    await put('file-0001.0', 900)
    state.ahead = 60 * 60_000 + 1

    expect((await infoOf(laptop, mac)).json.usage).toMatchObject({ files: 900, reserved: 0 })
    expect(cloud.sweep()).toBe(1)
    expect((await infoOf(laptop, mac)).json.usage).toMatchObject({ files: 0, reserved: 0 })
    expect(cloud.partFiles()).toEqual([])
  })

  it('полный файлами аккаунт синхронизирует записи за счёт своего запаса', async () => {
    await start({ maxAccountBytes: 3000, coreReserveBytes: 1000 })
    await settle()
    await put('file-0001.0', 2000)

    expect((await put('file-0002.0', 1)).json.error).toBe('account-full')
    expect(
      (await call(laptop, 'POST', '/v1/push', { records: fresh(laptop, 1, 3) }, { device: mac }))
        .status,
    ).toBe(200)
  })
})
