import { it, expect, describe, afterEach } from 'vitest'

import { plainCloud } from '../cloud/cloud-fake'
import type { CloudFiles } from '../cloud/cloud-parts'
import type { ArtifactKit } from './artifact-test-kit'
import { textPage, artifactKit } from './artifact-test-kit'

const kits: ArtifactKit[] = []
let clock = 1_000
const computer = async () => {
  const kit = await artifactKit({ now: () => (clock += 10) })
  kits.push(kit)

  return kit
}
afterEach(() => Promise.all(kits.splice(0).map((kit) => kit.dispose())))

const idOf = (saved: Awaited<ReturnType<ArtifactKit['save']>>) => {
  if (!saved.ok) throw new Error(saved.problems.join())

  return saved.id
}
const alive = (kit: ArtifactKit, kind: 'artver' | 'artfile') =>
  kit.book.records(kind).filter((record) => record.fields['deleted']?.[0] !== true)

/** Части аккаунта в памяти; onPut - что успело случиться, пока часть ехала. */
const partsCloud = (onPut: () => void = () => undefined) => {
  const parts = new Set<string>()
  const files = {
    account: 'account',
    reserve: () => Promise.resolve(0),
    put: (id: string) => {
      parts.add(id)
      onPut()

      return Promise.resolve()
    },
    get: () => Promise.resolve(null),
    remove: (ids: readonly string[]) => {
      ids.forEach((id) => parts.delete(id))

      return Promise.resolve()
    },
  } as unknown as CloudFiles

  return { parts, files }
}

describe('артефакты двух компьютеров', () => {
  it('удалили на одном, а на другом без связи сохранили новую версию - страница возвращается приватной', async () => {
    const link = plainCloud()
    const [mac, pc] = [await computer(), await computer()]
    const id = idOf(await mac.save(textPage('Plan')))
    mac.service.setAccess(id, { access: 'public', slug: 'link' })
    link.exchange(mac.book, pc.book)

    mac.service.remove([id])
    await pc.save(textPage('Plan'), { id })
    link.exchange(mac.book, pc.book, mac.book)
    for (const kit of [pc, mac]) await kit.service.heal()
    link.exchange(pc.book, mac.book)

    for (const kit of [mac, pc]) {
      expect(kit.service.cards()).toMatchObject([{ id, title: 'Plan', access: 'private' }])
      expect(kit.service.versions(id)).toMatchObject([{ isShown: true }])
    }
  })

  it('сохранили раньше, чем удалили, - версия и её файл уходят вслед за страницей', async () => {
    const link = plainCloud()
    const [mac, pc] = [await computer(), await computer()]
    const id = idOf(await mac.save(textPage('Plan')))
    link.exchange(mac.book, pc.book)

    await pc.save(textPage('Plan B'), { id })
    mac.service.remove([id])
    link.exchange(mac.book, pc.book)
    expect(alive(pc, 'artver')).toHaveLength(1)
    await pc.service.heal()

    expect(pc.service.cards()).toEqual([])
    expect([alive(pc, 'artver'), alive(pc, 'artfile')]).toEqual([[], []])
  })

  it('удалили на одном, а на другом вернули прежнюю версию - удаление остаётся, пустой оболочки нет', async () => {
    const link = plainCloud()
    const [mac, pc] = [await computer(), await computer()]
    const id = idOf(await mac.save(textPage('First')))
    await mac.save(textPage('Second'), { id })
    link.exchange(mac.book, pc.book)

    pc.service.remove([id])
    await mac.service.restore(id, mac.service.versions(id).at(-1)?.id ?? '')
    link.exchange(pc.book, mac.book, pc.book)
    for (const kit of [mac, pc]) {
      await kit.service.heal()
      expect(kit.service.cards()).toEqual([])
    }
  })

  it('показанная версия ушла на другом компьютере - видно последнюю живую', async () => {
    const link = plainCloud()
    const [mac, pc] = [await computer(), await computer()]
    const id = idOf(await mac.save(textPage('First')))
    await mac.save(textPage('Second'), { id })
    link.exchange(mac.book, pc.book)
    const first = mac.service.versions(id).at(-1)?.id ?? ''

    expect(await mac.service.restore(id, first)).toBe(true)
    pc.book.write(first, { deleted: true })
    link.exchange(pc.book, mac.book)
    expect(mac.service.versions(id).some((version) => version.isShown)).toBe(false)
    await mac.service.heal()

    expect(mac.service.cards()).toMatchObject([{ title: 'Second' }])
    expect(mac.service.versions(id)).toMatchObject([{ isShown: true }])
  })

  it('«оставить здесь»: ни страница, ни её версии и файлы в новый аккаунт не уходят, новая - уходит', async () => {
    const mac = await computer()
    const { parts, files } = partsCloud()
    const kept = idOf(await mac.save(textPage('Mine')))
    mac.book.switchAccount('account', () => true)
    mac.sync.connect(() => files)
    // Правка оставленной остаётся вместе с ней.
    await mac.save(textPage('Mine again'), { id: kept })
    await mac.sync.kick()
    expect([mac.book.pending, parts.size]).toEqual([0, 0])

    await mac.save(textPage('Shared'))
    await mac.sync.kick()
    expect(mac.book.outgoing()).toHaveLength(3)
    expect(parts.size).toBe(1)
  })

  it('удалили, пока файл уезжал, - в облаке от него ничего не остаётся', async () => {
    const mac = await computer()
    mac.book.switchAccount('account')
    const { parts, files } = partsCloud(() =>
      mac.service.remove(mac.service.rows().map((row) => row.id)),
    )
    await mac.save(textPage('Gone'))
    mac.sync.connect(() => files)
    await mac.sync.kick()
    await mac.purged()

    expect(parts.size).toBe(0)
    expect(mac.book.records('artfile').map((record) => record.fields['purged']?.[0])).toEqual([
      true,
    ])
  })
})
