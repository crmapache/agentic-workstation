import { rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { SyncGroup } from '@shared/settings-sync'

import { plainCloud } from '../cloud/cloud-fake'
import { RecordBook } from '../cloud/record-book'
import type { StoredBook } from '../cloud/record-book'
import { JsonFile } from '../storage/json-file'
import type { SettingValue, SettingSource } from './setting-source'
import type { StoredSettingsSync } from './settings-agreement'
import { SETTING_KINDS } from './settings-book'
import type { SettingKind } from './settings-book'
import { SettingsSync } from './settings-sync'

let dir = ''
let clock = 1_000

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aw-settings-'))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const source = (
  group: SyncGroup,
  prefix: string,
  values: Record<string, SettingValue>,
  more: Partial<SettingSource> = {},
): SettingSource => ({
  group,
  prefix,
  read: () => ({ ...values }),
  apply: (changes) => {
    for (const [name, value] of changes) {
      if (value === undefined) delete values[name]
      else values[name] = value
    }
  },
  ...more,
})

const computer = async (
  name: string,
  sources: SettingSource[],
  account: string | null = 'account',
) => {
  const book = await RecordBook.load<SettingKind>({
    file: new JsonFile<StoredBook<SettingKind>>(join(dir, `${name}-book.json`)),
    kinds: SETTING_KINDS,
    label: name,
    leavesWithAccount: true,
    now: () => (clock += 1),
  })
  const sync = await SettingsSync.load({
    book,
    file: new JsonFile<StoredSettingsSync>(join(dir, `${name}.json`)),
    onState: () => undefined,
  })
  sync.connect({ sources, prepare: () => Promise.resolve(), elsewhere: () => [] })
  sync.setAccount(account)

  return { book, sync }
}

type Computer = Awaited<ReturnType<typeof computer>>

/** Сверились с облаком и друг с другом: по два круга, чтобы дошло и встречное. */
const meet = async (link: ReturnType<typeof plainCloud>, ...computers: Computer[]) => {
  for (let round = 0; round < 2; round += 1) {
    for (const { book, sync } of computers) {
      link.exchange(book)
      sync.synced()
      await sync.settle()
      link.exchange(book)
    }
  }
}

describe('настройки между компьютерами', () => {
  it('первый компьютер отдаёт свои, на втором встают настройки аккаунта, прежние возвращаются', async () => {
    const link = plainCloud()
    const mac = { 'look/size': 110, 'look/zone/UTC': true }
    const pc = { 'look/size': 90, 'look/zone/Asia/Tokyo': true }
    const first = await computer('mac', [source('look', 'look/', mac)])
    await meet(link, first)
    const second = await computer('pc', [source('look', 'look/', pc)])
    await meet(link, second, first)

    // Элементы списка складываются, одиночное значение - аккаунта.
    expect(pc).toEqual({ 'look/size': 110, 'look/zone/UTC': true, 'look/zone/Asia/Tokyo': true })
    expect(mac).toEqual(pc)
    expect(second.sync.state().replaced).toBe(1)

    await second.sync.restore()
    await meet(link, second, first)
    expect(mac['look/size']).toBe(90)
    expect(second.sync.state().replaced).toBe(0)
  })

  it('до первой сверки ничего не уходит и не ставится: новое имя могло быть уже в аккаунте', async () => {
    const { book, sync } = await computer('mac', [source('look', 'look/', { 'look/size': 1 })])
    await sync.settle()

    expect(book.pending).toBe(0)
    expect(sync.state().isActive).toBe(false)
  })

  it('правка и удаление едут в обе стороны, пустая сверка ничего не пишет', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/zone/UTC': true, 'look/size': null }
    const pc: Record<string, SettingValue> = {}
    const first = await computer('mac', [source('look', 'look/', mac)])
    const second = await computer('pc', [source('look', 'look/', pc)])
    await meet(link, first, second)
    // null - настоящее значение, а не удаление.
    expect(pc).toEqual({ 'look/zone/UTC': true, 'look/size': null })

    delete pc['look/zone/UTC']
    pc['look/size'] = 120
    await meet(link, second, first)
    expect(mac).toEqual({ 'look/size': 120 })

    await first.sync.settle()
    expect(first.book.pending).toBe(0)
  })

  it('два компьютера впервые сохранили одно имя порознь - сходятся на поздней правке', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/size': 1 }
    const pc: Record<string, SettingValue> = { 'look/size': 2 }
    const first = await computer('mac', [source('look', 'look/', mac)])
    const second = await computer('pc', [source('look', 'look/', pc)])
    // Оба решили, что аккаунт пуст, и завели по записи.
    for (const one of [first, second]) {
      one.sync.synced()
      await one.sync.settle()
    }
    await meet(link, first, second)
    expect(link.size()).toBe(2)
    expect(mac['look/size']).toBe(pc['look/size'])

    mac['look/size'] = 3
    await meet(link, first, second)
    expect(pc['look/size']).toBe(3)
  })

  it('выключенная группа живёт сама; включили - встают настройки аккаунта', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'sound/volume': 1 }
    const pc: Record<string, SettingValue> = { 'sound/volume': 1 }
    const first = await computer('mac', [source('sound', 'sound/', mac)])
    const second = await computer('pc', [source('sound', 'sound/', pc)])
    await meet(link, first, second)
    await second.sync.setGroup('sound', false)

    mac['sound/volume'] = 5
    pc['sound/volume'] = 7
    await meet(link, first, second)
    expect([mac['sound/volume'], pc['sound/volume']]).toEqual([5, 7])

    await second.sync.setGroup('sound', true)
    expect(pc['sound/volume']).toBe(5)
    expect(second.sync.state().replaced).toBe(1)
  })

  it('чего этот компьютер не знает, того не стирает: избранное проекта, которого здесь нет', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'projects/a/file': true }
    const first = await computer('mac', [source('projects', 'projects/', mac)])
    const second = await computer('pc', [
      source('projects', 'projects/', {}, { knows: () => false }),
    ])
    await meet(link, first, second)

    expect(mac).toEqual({ 'projects/a/file': true })
  })

  it('IDE другой версии принимает значение по-своему - правки не гоняются по кругу', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/size': 500 }
    const pc: Record<string, SettingValue> = {}
    const first = await computer('mac', [source('look', 'look/', mac)])
    const second = await computer('pc', [
      source('look', 'look/', pc, {
        apply: (changes) => {
          for (const [name, value] of changes) pc[name] = Math.min(Number(value), 150)
        },
      }),
    ])
    await meet(link, first, second)
    await meet(link, first, second)

    expect([mac['look/size'], pc['look/size']]).toEqual([500, 150])
  })

  it('папку проекта перенесли - избранное приезжает в новую, а не стирается у всех', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'projects/a/file': true }
    let folder = '/old'
    const first = await computer('mac', [
      source('projects', 'projects/', mac, { place: () => folder }),
    ])
    await meet(link, first)

    folder = '/new'
    delete mac['projects/a/file']
    await meet(link, first)
    expect(mac).toEqual({ 'projects/a/file': true })

    // А снятое на том же месте - и правда снято.
    delete mac['projects/a/file']
    await meet(link, first)
    expect(mac).toEqual({})
  })

  it('настройка из версии новее: до обновления IDE её не трогает, после - берёт, а не сбрасывает', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/new': 'big' }
    const pc: Record<string, SettingValue> = {}
    const first = await computer('mac', [source('look', 'look/', mac)])
    const old = await computer('pc', [source('look', 'look/', pc, { apply: () => undefined })])
    await meet(link, first, old)
    await old.book.flush()

    // Обновились: у настройки появилось здешнее «по умолчанию».
    pc['look/new'] = 'normal'
    const updated = await computer('pc', [source('look', 'look/', pc)])
    await meet(link, updated, first)
    expect([pc['look/new'], mac['look/new']]).toEqual(['big', 'big'])
  })

  it('порядок полей - не правка', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/bar': { order: ['a'], hidden: [] } }
    const { book, sync } = await computer('mac', [source('look', 'look/', mac)])
    await meet(link, { book, sync })

    mac['look/bar'] = { hidden: [], order: ['a'] }
    await sync.settle()
    expect(book.pending).toBe(0)
  })

  it('удалили в аккаунте, пока здесь синхронизация стояла, - здешнее остаётся и возвращается всем', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/zone/UTC': true }
    const pc: Record<string, SettingValue> = {}
    const first = await computer('mac', [source('look', 'look/', mac)])
    const second = await computer('pc', [source('look', 'look/', pc)])
    await meet(link, first, second)
    second.sync.setAccount(null)
    await second.sync.settle()
    delete mac['look/zone/UTC']
    await meet(link, first)

    second.sync.setAccount('account')
    await meet(link, second, first)
    expect([pc, mac]).toEqual([{ 'look/zone/UTC': true }, { 'look/zone/UTC': true }])
  })

  it('заменённое при входе можно вернуть и после выхода, второй вход его не затирает', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/size': 110 }
    const pc: Record<string, SettingValue> = { 'look/size': 90 }
    const first = await computer('mac', [source('look', 'look/', mac)])
    const second = await computer('pc', [source('look', 'look/', pc)])
    await meet(link, first, second)
    second.sync.setAccount(null)
    await second.sync.settle()
    expect([pc['look/size'], second.sync.state().replaced]).toEqual([110, 1])

    pc['look/size'] = 100
    second.sync.setAccount('account')
    await meet(link, second)
    second.sync.setAccount(null)
    await second.sync.restore()
    expect([pc['look/size'], second.sync.state().replaced]).toEqual([90, 0])
    expect(second.book.pending).toBe(0)
  })

  it('«оставить здесь» - и про настройки: уходят только правки после входа', async () => {
    const link = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/size': 1, 'look/zone/UTC': true }
    const one = await computer('mac', [source('look', 'look/', mac)], null)
    one.book.switchAccount('account', () => true)
    one.sync.setAccount('account')
    await meet(link, one)
    expect([link.size(), mac]).toEqual([0, { 'look/size': 1, 'look/zone/UTC': true }])

    mac['look/zone/Asia/Tokyo'] = true
    await meet(link, one)
    expect(link.size()).toBe(1)
  })

  it('вышли - приехавшее, что своим не стало, убирают сами источники', async () => {
    const link = plainCloud()
    let left = 0
    const one = await computer('mac', [
      source('look', 'look/', {}, { leave: () => void (left += 1) }),
    ])
    await meet(link, one)
    const before = left
    await one.sync.settle()
    expect(left).toBe(before)

    one.sync.setAccount(null)
    await one.sync.settle()
    expect(left).toBe(before + 1)
  })

  it('вышли - прежнее забыто; другой аккаунт прежних настроек не получает', async () => {
    const link = plainCloud()
    const other = plainCloud()
    const mac: Record<string, SettingValue> = { 'look/size': 1 }
    const { book, sync } = await computer('mac', [source('look', 'look/', mac)])
    await meet(link, { book, sync })

    sync.setAccount(null)
    mac['look/size'] = 2
    await sync.settle()
    expect(book.pending).toBe(0)

    book.switchAccount('second')
    expect(book.outgoing()).toEqual([])
    sync.setAccount('second')
    await meet(other, { book, sync })
    expect(other.size()).toBe(1)
  })
})
