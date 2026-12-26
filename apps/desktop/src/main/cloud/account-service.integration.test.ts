import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach } from 'vitest'

import type { AccountState } from '@shared/account'

import type { DeviceInfo } from '@agentic-workstation/cloud-protocol/account-api'
import { formatAccountKey } from '@agentic-workstation/cloud-protocol/node-account'
import { configFromEnv } from '@agentic-workstation/cloud/config'
import { createCloud } from '@agentic-workstation/cloud/server'

import { loginDraft, secretsKit } from '../secrets/secret-test-kit'
import { JsonFile } from '../storage/json-file'
import type { VaultCipher } from '../storage/vault'
import { Vault } from '../storage/vault'
import { trackerKit } from '../tracker/tracker-test-kit'
import { TrackerTree } from '../tracker/tracker-tree'
import { guestClient, memberClient } from './account-client'
import type { StoredAccount } from './account-service'
import { AccountService } from './account-service'
import { CloudBooks } from './cloud-books'
import { httpTransport } from './cloud-client'
import { CloudKeys } from './cloud-keys'
import type { StoredCloud } from './cloud-service'
import { CloudService } from './cloud-service'

/** Шифр хранилища без связки ключей: в проверке секрет живёт открытым во временной папке. */
const PLAIN: VaultCipher = {
  available: () => true,
  encrypt: (text) => Buffer.from(text),
  decrypt: (data) => data.toString(),
}
const EMAIL = 'max@example.com'
const closers: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

/** Настоящий сервер облака во временной папке; письма ловятся здесь. */
const server = async () => {
  const letters: string[] = []
  const cloud = createCloud(
    {
      ...configFromEnv({}),
      port: 0,
      dataDir: await mkdtemp(join(tmpdir(), 'aw-cloud-')),
      minFreeDiskBytes: 0,
      lettersPerHour: 100,
    },
    () => undefined,
    Date.now,
    {
      code: (_to, code) => {
        letters.push(code)

        return Promise.resolve()
      },
      report: () => Promise.resolve(),
    },
  )
  const url = `http://127.0.0.1:${await cloud.listen(0)}`

  closers.push(() => cloud.close())

  return { url, letters }
}

type Server = Awaited<ReturnType<typeof server>>

/** Компьютер: доска, хранилище, облако и аккаунт на своих папках. */
const machine = async (
  { url, letters }: Server,
  name: string,
  answers: { allow?: boolean; join?: boolean } = {},
) => {
  const home = await mkdtemp(join(tmpdir(), 'aw-account-'))
  const board = await trackerKit({ remote: `github.com/me/${name}` })
  const secrets = await secretsKit()
  const keys = new CloudKeys(await Vault.load(join(home, 'cloud.vault'), PLAIN))
  const states: AccountState[] = []
  const asked: string[] = []
  const watch: { account: AccountService | null } = { account: null }
  const info: DeviceInfo = { name, platform: 'mac', app: '0.2.0' }
  const cloud = await CloudService.load({
    keys,
    file: new JsonFile<StoredCloud>(join(home, 'cloud.json')),
    book: new CloudBooks([board.book, secrets.book]),
    transportFor: (signer) => httpTransport(url, signer),
    onState: (state) => watch.account?.cloudChanged(state),
    revealKey: () => Promise.resolve(true),
    confirmSwitch: () => Promise.resolve(true),
    sync: { waitSeconds: 1, backoffMs: [30] },
  })
  const account = await AccountService.load({
    cloud,
    keys,
    file: new JsonFile<StoredAccount>(join(home, 'account.json')),
    guest: (device, life) => guestClient(url, device, life),
    member: (own, device) => memberClient(url, own, device),
    device: () => info,
    holdings: () => ({
      boards: new TrackerTree(board.book.records()).busySpaces(),
      secrets: secrets.book.aliveCount,
      artifacts: 0,
    }),
    isBoards: (book) => book === board.book,
    gatherFiles: () => Promise.resolve(0),
    confirmJoin: (_email, merge) => {
      asked.push(`join ${merge}`)

      return Promise.resolve(answers.join !== false)
    },
    confirmComputer: (computer, number) => {
      asked.push(`${computer} ${number}`)

      return Promise.resolve(answers.allow !== false)
    },
    confirmDelete: () => Promise.resolve(true),
    onState: (state) => states.push(state),
    pairing: { waitSeconds: 1, retryMs: 30 },
  })

  watch.account = account
  closers.push(() => board.service.close())
  closers.push(() => cloud.close())
  closers.push(() => account.close())

  /** Войти до ответа на код: дальше шаг говорит сам. */
  const signIn = async () => {
    expect((await account.sendCode(EMAIL)).ok).toBe(true)

    return account.checkCode(letters.at(-1) ?? '')
  }
  /** Своя доска с карточкой: ей есть что терять при входе в чужой аккаунт. */
  const ownBoard = async () => {
    const listId = await board.make({
      kind: 'list.create',
      title: 'Своя',
      template: 'board',
      columns: [],
    })
    const groupId = await board.make({ kind: 'group.create', listId, title: 'Группа' })

    await board.make({ kind: 'card.create', groupId, fields: { title: 'Карточка' } })
  }
  const cards = () =>
    board.book
      .records()
      .filter((record) => record.kind === 'project')
      .map((record) => record.fields['title']?.[0])
      .sort()

  return { board, secrets, keys, cloud, account, states, asked, signIn, ownBoard, cards, name }
}

const until = async (check: () => boolean, what: string, ms = 8000) => {
  const started = Date.now()

  while (!check()) {
    if (Date.now() - started > ms) throw new Error(`не дождался: ${what}`)

    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

const synced = (one: Awaited<ReturnType<typeof machine>>) =>
  until(() => one.cloud.state().status === 'synced', `${one.name} сверен`)

describe('аккаунт по почте', () => {
  it('новая почта привязывается к ключу компьютера: доски остаются, компьютер в списке', async () => {
    const mac = await machine(await server(), 'Mac')

    await mac.board.make({ kind: 'list.create', title: 'Доска', template: 'board', columns: [] })
    await synced(mac)

    const before = mac.cloud.state().accountId

    expect((await mac.signIn()).ok).toBe(true)
    await synced(mac)
    expect(mac.account.state()).toMatchObject({
      step: { kind: 'signedIn', email: EMAIL },
      loss: null,
      info: { computers: [{ name: 'Mac', isHere: true }] },
    })
    expect(mac.cloud.state().accountId).toBe(before)
  })

  it('неверный код оставляет на шаге, без почты код не просят', async () => {
    const home = await server()
    const mac = await machine(home, 'Mac')

    expect(await mac.account.sendCode('не почта')).toMatchObject({ ok: false, code: 'badEmail' })
    await mac.account.sendCode(EMAIL)

    const wrong = home.letters[0] === '000000' ? '000001' : '000000'

    expect((await mac.account.checkCode(wrong)).state.step).toMatchObject({
      kind: 'code',
      triesLeft: 4,
    })
    expect(mac.account.cancel().step).toEqual({ kind: 'signedOut' })
  })

  it('второй компьютер: одно число на двух экранах, «да» - и доски здесь', async () => {
    const home = await server()
    const mac = await machine(home, 'Mac')

    await mac.board.make({ kind: 'list.create', title: 'Доска', template: 'board', columns: [] })
    await mac.signIn()
    await synced(mac)

    const windows = await machine(home, 'Windows')

    await windows.signIn()
    await until(() => windows.account.state().step.kind === 'signedIn', 'вход второго')
    await synced(windows)

    const numbers = windows.states.flatMap(({ step }) =>
      step.kind === 'joining' && step.number ? [step.number] : [],
    )

    expect(mac.asked).toEqual([`Windows ${numbers[0] ?? ''}`])
    expect(windows.cloud.state().accountId).toBe(mac.cloud.state().accountId)
    await until(() => windows.cards().includes('Доска'), 'доска на втором')
    await mac.account.refresh()
    expect(mac.account.state().info?.computers.map(({ name }) => name)).toEqual(['Mac', 'Windows'])
  })

  it('«нет» на первом компьютере: ключ восстановления всё ещё подходит', async () => {
    const home = await server()
    const mac = await machine(home, 'Mac', { allow: false })

    await mac.signIn()
    await synced(mac)

    const windows = await machine(home, 'Windows')

    await windows.signIn()
    await until(() => {
      const { step } = windows.account.state()

      return step.kind === 'joining' && step.isDenied
    }, 'отказ')

    expect(await windows.account.useRecoveryKey('ABCDE')).toMatchObject({ code: 'badKey' })
    expect(
      await windows.account.useRecoveryKey(formatAccountKey(Buffer.alloc(32, 5))),
    ).toMatchObject({ code: 'wrongKey' })

    const secret = mac.keys.account()?.secret ?? Buffer.alloc(0)

    expect((await windows.account.useRecoveryKey(formatAccountKey(secret))).ok).toBe(true)
    expect(windows.account.state().step.kind).toBe('signedIn')
  })

  it('своё на втором: «только доски» увозит доски, а записи хранилища остаются здесь', async () => {
    const home = await server()
    const mac = await machine(home, 'Mac')

    await mac.board.make({ kind: 'list.create', title: 'С мака', template: 'board', columns: [] })
    await mac.signIn()
    await synced(mac)

    const windows = await machine(home, 'Windows')

    await windows.ownBoard()
    await windows.secrets.save(loginDraft())
    await synced(windows)
    await windows.signIn()
    await until(() => windows.account.state().step.kind === 'merge', 'вопрос о своём')
    expect(windows.account.state().step).toMatchObject({ holdings: { boards: 1, secrets: 1 } })

    expect((await windows.account.merge('boards')).ok).toBe(true)
    expect(windows.asked).toEqual(['join boards'])
    await synced(windows)
    await until(() => mac.cards().length === 2, 'доска второго на первом')
    expect(mac.secrets.book.aliveCount).toBe(0)
    expect(windows.secrets.book.aliveCount).toBe(1)
  })

  it('«оставить здесь» не спрашивает и ничего не увозит; отказ в системном окне - тоже', async () => {
    const home = await server()
    const mac = await machine(home, 'Mac')

    await mac.board.make({ kind: 'list.create', title: 'С мака', template: 'board', columns: [] })
    await mac.signIn()
    await synced(mac)

    const windows = await machine(home, 'Windows', { join: false })

    await windows.ownBoard()
    await synced(windows)
    await windows.signIn()
    await until(() => windows.account.state().step.kind === 'merge', 'вопрос о своём')
    expect(await windows.account.merge('all')).toMatchObject({ ok: false, code: 'cancelled' })
    expect(windows.account.state().step.kind).toBe('merge')
    expect((await windows.account.merge('none')).ok).toBe(true)
    await synced(windows)
    await until(() => windows.cards().includes('С мака'), 'доска аккаунта')
    expect(windows.cards()).toHaveLength(2)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(mac.cards()).toEqual(['С мака'])
  })

  it('убранный компьютер встаёт и узнаёт почему, а вход возвращает его', async () => {
    const home = await server()
    const mac = await machine(home, 'Mac')

    await mac.signIn()
    await synced(mac)

    const windows = await machine(home, 'Windows')

    await windows.signIn()
    await until(() => windows.account.state().step.kind === 'signedIn', 'вход второго')
    await mac.account.refresh()

    const key = mac.account.state().info?.computers.find((one) => !one.isHere)?.key ?? ''

    expect((await mac.account.removeComputer(key)).ok).toBe(true)
    await until(() => windows.account.state().loss === 'removed', 'потеря')
    expect(windows.cloud.state()).toMatchObject({ status: 'error', failure: 'removed' })

    expect((await windows.signIn()).ok).toBe(true)
    await synced(windows)
    expect(windows.account.state()).toMatchObject({ loss: null, step: { kind: 'signedIn' } })
  })

  it('выход оставляет всё здесь, повторный вход - без вопросов', async () => {
    const mac = await machine(await server(), 'Mac')

    await mac.board.make({ kind: 'list.create', title: 'Доска', template: 'board', columns: [] })
    await mac.signIn()
    await synced(mac)
    await mac.account.signOut()
    expect(mac.cloud.state().status).toBe('off')
    expect(mac.account.state()).toEqual({ step: { kind: 'signedOut' }, loss: null, info: null })
    expect(mac.cards()).toEqual(['Доска'])

    await mac.signIn()
    await synced(mac)
    expect(mac.account.state().step.kind).toBe('signedIn')
  })

  it('удаление на одном: второй встаёт и не заливает обратно, новая жизнь - новым ключом', async () => {
    const home = await server()
    const mac = await machine(home, 'Mac')

    await mac.board.make({ kind: 'list.create', title: 'Доска', template: 'board', columns: [] })
    await mac.signIn()
    await synced(mac)

    const windows = await machine(home, 'Windows')

    await windows.signIn()
    await until(() => windows.cards().includes('Доска'), 'доска на втором')

    const old = windows.cloud.state().accountId

    expect((await mac.account.deleteAccount()).ok).toBe(true)
    expect(mac.cloud.state().status).toBe('off')
    await until(() => windows.account.state().loss === 'deleted', 'потеря')
    expect(windows.cards()).toEqual(['Доска'])

    // Почта свободна: второй заводит аккаунт заново, доска уходит в него.
    await windows.signIn()
    await synced(windows)
    expect(windows.cloud.state().accountId).not.toBe(old)
    expect(windows.account.state()).toMatchObject({ loss: null, step: { kind: 'signedIn' } })
  })
})
