import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach } from 'vitest'

import { TRASH_DAYS } from '@shared/artifacts'
import { DAY_MS } from '@shared/time-units'

import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'

import { plainCloud } from '../cloud/cloud-fake'
import type { ArtifactKit } from './artifact-test-kit'
import { textPage, artifactKit } from './artifact-test-kit'

const kits: ArtifactKit[] = []
const clock = { now: 1_000_000 }
const kitOf = async () => {
  const kit = await artifactKit({ now: () => (clock.now += 10) })
  kits.push(kit)

  return kit
}
afterEach(() => Promise.all(kits.splice(0).map((kit) => kit.dispose())))

const pageIn = async (kit: ArtifactKit, title = 'Plan') => {
  const saved = await kit.save(textPage(title))
  if (!saved.ok) throw new Error(saved.problems.join())

  return saved.id
}
const files = async (kit: ArtifactKit) => (await readdir(join(kit.dir, 'files'))).length

describe('корзина артефактов', () => {
  it('убранная страница лежит со всеми версиями и возвращается как была', async () => {
    const kit = await kitOf()
    const id = await pageIn(kit)
    await kit.save(textPage('Plan B'), { id })
    kit.service.trash([id])
    await kit.purged()

    expect(kit.service.cards()[0]?.trashedAt).toBeGreaterThan(0)
    expect(await files(kit)).toBe(2)
    // Агент её не правит: человек её убрал.
    expect(await kit.save(textPage('Plan C'), { id })).toMatchObject({ ok: false })

    kit.service.untrash([id])
    expect(kit.service.cards()).toMatchObject([{ id, title: 'Plan B', trashedAt: null }])
    expect(kit.service.versions(id)).toHaveLength(2)
  })

  it('через 30 дней стирается сама, раньше - нет', async () => {
    const kit = await kitOf()
    const [old, kept] = [await pageIn(kit, 'Old'), await pageIn(kit, 'Kept')]
    kit.service.trash([old])
    clock.now += TRASH_DAYS * DAY_MS - 1000
    kit.service.eraseOverdue()
    expect(kit.service.cards()).toHaveLength(2)

    clock.now += 1000
    kit.service.eraseOverdue()
    await kit.purged()
    expect(kit.service.cards().map((card) => card.id)).toEqual([kept])
    expect(await files(kit)).toBe(1)
  })

  it('ссылка закрывается сразу, слова гостей остаются заметками', async () => {
    const kit = await kitOf()
    const id = await pageIn(kit)
    kit.service.setAccess(id, { access: 'public', slug: 'link' })
    const thread: Thread = {
      id: 'thread',
      at: { quote: 'Lead' },
      resolved: false,
      messages: [{ id: 'm', uid: 'guest', by: 'Lena', time: 1, text: 'Why?' }],
    }
    const removed = vi.fn()
    kit.service.connectSite({
      changed: vi.fn(),
      removed,
      threads: () => (kit.service.row(id)?.slug ? [thread] : []),
      act: () => Promise.resolve(),
    })
    kit.service.trash([id])

    expect(removed).toHaveBeenCalledWith(expect.objectContaining({ slug: 'link' }))
    kit.service.untrash([id])
    expect(kit.service.cards()[0]).toMatchObject({ access: 'private', link: null })
    expect(kit.service.threads(id)).toMatchObject([{ messages: [{ by: 'Lena', text: 'Why?' }] }])
  })

  it('здесь убрали, а на другом компьютере без связи сохранили новую версию - страница на полке', async () => {
    const link = plainCloud()
    const [mac, pc] = [await kitOf(), await kitOf()]
    const id = await pageIn(mac)
    link.exchange(mac.book, pc.book)
    mac.service.trash([id])
    await pc.save(textPage('Plan B'), { id })
    link.exchange(mac.book, pc.book, mac.book)
    for (const kit of [mac, pc]) await kit.service.heal()

    for (const kit of [mac, pc])
      expect(kit.service.cards()).toMatchObject([{ title: 'Plan B', trashedAt: null }])
  })

  it('убранное на одном компьютере лежит в корзине и на другом', async () => {
    const link = plainCloud()
    const [mac, pc] = [await kitOf(), await kitOf()]
    const id = await pageIn(mac)
    link.exchange(mac.book, pc.book)
    mac.service.trash([id])
    link.exchange(mac.book, pc.book)
    await pc.service.heal()

    expect(pc.service.cards()[0]?.trashedAt).toBeGreaterThan(0)
  })
})
