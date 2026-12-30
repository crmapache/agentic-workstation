import { mkdir, readdir, symlink, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { it, expect, describe, afterEach } from 'vitest'

import type { CommentAct } from '@agentic-workstation/artifact-kit/page/messages'

import type { ArtifactKit } from './artifact-test-kit'
import { textPage, artifactKit } from './artifact-test-kit'

const kits: ArtifactKit[] = []
const kitOf = async (...args: Parameters<typeof artifactKit>) => {
  const kit = await artifactKit(...args)
  kits.push(kit)

  return kit
}
afterEach(() => Promise.all(kits.splice(0).map((kit) => kit.dispose())))

/** PNG 3 на 2: заголовок и IHDR - размеру больше ничего не нужно. */
const png = Buffer.concat([
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
  Buffer.from([0, 0, 0, 3, 0, 0, 0, 2, 8, 6, 0, 0, 0, 0, 0, 0, 0]),
])
const pictured = (path: string) => ({
  title: 'With a picture',
  blocks: [{ type: 'section', title: 'S', blocks: [{ type: 'image', src: path, caption: 'c' }] }],
})
const idOf = (saved: Awaited<ReturnType<ArtifactKit['save']>>) => {
  if (!saved.ok) throw new Error(saved.problems.join('\n'))

  return saved.id
}
const files = async (kit: ArtifactKit) => (await readdir(join(kit.dir, 'files'))).length

describe('сохранение', () => {
  it('новая страница встаёт на полку приватной, с обложкой', async () => {
    const kit = await kitOf()
    const id = idOf(
      await kit.save(textPage('Agent **week**'), { project: { name: 'aw', path: '/p/aw' } }),
    )

    expect(kit.service.cards()).toMatchObject([
      {
        id,
        title: 'Agent week',
        project: 'aw',
        access: 'private',
        link: null,
        palette: 'lavender',
        comments: 0,
      },
    ])
    expect((await kit.service.page(id))?.title).toBe('Agent **week**')
  })

  it('отказ ничего не оставляет: ни записи, ни файла', async () => {
    const kit = await kitOf()
    const saved = await kit.save({ title: 'x', blocks: [{ type: 'colums' }] })

    expect(saved).toMatchObject({ ok: false })
    expect(kit.book.records()).toEqual([])
    expect(await kit.save(pictured('/no/such.png'))).toEqual({
      ok: false,
      problems: ['/no/such.png: there is no such file'],
    })
    expect(kit.book.records()).toEqual([])
  })

  it('картинка с диска ложится внутрь, с размерами; путь со страницы уходит', async () => {
    const kit = await kitOf()
    const path = join(kit.dir, 'shot.png')
    await writeFile(path, png)
    const page = await kit.service.page(idOf(await kit.save(pictured(path))))
    const [src = '', asset] = Object.entries(page?.assets ?? {})[0] ?? []

    expect(src).toMatch(/^asset:[0-9a-f]{64}$/)
    expect(asset).toMatchObject({ name: 'shot.png', type: 'image/png', width: 3, height: 2 })
    expect(JSON.stringify(page)).not.toContain(kit.dir)
  })

  it('файл с ключами и чужой тип на страницу не берёт', async () => {
    const kit = await kitOf()
    await writeFile(join(kit.dir, '.env'), 'KEY=1')
    await writeFile(join(kit.dir, 'notes.txt'), 'hello')
    const block = (name: string) => ({
      title: 'x',
      blocks: [
        {
          type: 'section',
          title: 'S',
          blocks: [{ type: 'files', items: [{ src: join(kit.dir, name) }] }],
        },
      ],
    })

    expect(await kit.save(block('.env'))).toMatchObject({ ok: false })
    // Имя невинное, а ведёт к ключу: решает настоящий путь.
    await mkdir(join(kit.dir, '.ssh'))
    await writeFile(join(kit.dir, '.ssh', 'id_rsa'), 'KEY')
    await symlink(join(kit.dir, '.ssh', 'id_rsa'), join(kit.dir, 'link.txt'))
    expect(await kit.save(block('link.txt'))).toMatchObject({ ok: false })
    expect(await kit.save(block('notes.txt'))).toMatchObject({ ok: true })
    expect(await kit.save(pictured(join(kit.dir, 'notes.txt')))).toMatchObject({ ok: false })
  })

  it('номера версий, сохранённых до того, как их стали хранить, не сдвигаются', async () => {
    const kit = await kitOf()
    const id = idOf(await kit.save(textPage('Page 1')))
    for (let step = 2; step <= 10; step += 1) await kit.save(textPage(`Page ${step}`), { id })
    // Как писала прежняя IDE: номера в записи нет.
    for (const { id: version } of kit.service.versions(id)) kit.book.write(version, { number: 0 })
    const third = kit.service.versions(id).find(({ number }) => number === 3)?.id
    await kit.save(textPage('Page 11'), { id })
    await kit.save(textPage('Page 12'), { id })
    const versions = kit.service.versions(id)

    expect(versions.map(({ number }) => number)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3])
    expect(versions.at(-1)?.id).toBe(third)
  })

  it('правка - новая версия той же страницы, картинка лежит один раз', async () => {
    const kit = await kitOf()
    const path = join(kit.dir, 'shot.png')
    await writeFile(path, png)
    const id = idOf(await kit.save(pictured(path)))
    const page = await kit.service.page(id)
    idOf(await kit.save({ ...page, title: 'Second' }, { id, note: 'new title' }))

    expect(kit.service.cards()).toMatchObject([{ id, title: 'Second' }])
    expect(kit.service.versions(id)).toMatchObject([
      { note: 'new title', isShown: true },
      { isShown: false },
    ])
    // Две страницы и одна картинка.
    expect(await files(kit)).toBe(3)
  })

  it('чужой артефакт и чужая картинка - отказ словами', async () => {
    const kit = await kitOf()

    expect(await kit.save(textPage('x'), { id: 'нет' })).toEqual({
      ok: false,
      problems: ['there is no artifact нет'],
    })
    expect(await kit.save(pictured(`asset:${'0'.repeat(64)}`))).toMatchObject({ ok: false })
  })
})

describe('версии', () => {
  it('держит десять последних и показанную, файлы лишних уходят с диска', async () => {
    let time = 1000
    const kit = await kitOf({ now: () => (time += 1) })
    const id = idOf(await kit.save(textPage('v0')))
    const [first] = kit.service.versions(id)
    for (let i = 1; i <= 12; i += 1) await kit.save(textPage(`v${i}`), { id })
    await kit.purged()

    expect(kit.service.versions(id)).toHaveLength(10)
    expect(kit.service.versions(id).some((one) => one.id === first?.id)).toBe(false)
    expect(await files(kit)).toBe(10)
  })

  it('возврат показывает прежнюю страницу, новые версии на месте', async () => {
    const kit = await kitOf()
    const id = idOf(await kit.save(textPage('one')))
    await kit.save(textPage('two'), { id })
    const old = kit.service.versions(id).find((version) => !version.isShown)

    expect(await kit.service.restore(id, old?.id ?? '')).toBe(true)
    expect(kit.service.cards()[0]).toMatchObject({ title: 'one', version: old?.id })
    expect(kit.service.versions(id)).toHaveLength(2)
  })
})

describe('полка', () => {
  it('копия - своя страница: правка одной другую не трогает', async () => {
    const kit = await kitOf()
    const path = join(kit.dir, 'shot.png')
    await writeFile(path, png)
    const id = idOf(await kit.save(pictured(path), { palette: 'sage' }))
    const copy = await kit.service.duplicate(id, (title) => `${title} (copy)`)
    kit.service.erase([id])
    await kit.purged()

    expect(kit.service.cards()).toMatchObject([
      { id: copy, title: 'With a picture (copy)', palette: 'sage' },
    ])
    const page = await kit.service.page(copy ?? '')
    const src = Object.keys(page?.assets ?? {})[0] ?? ''
    expect(await kit.contents.asset(kit.service.row(copy ?? '')?.version ?? '', src)).not.toBeNull()
  })

  it('удаление освобождает диск и переживает перезапуск', async () => {
    const kit = await kitOf()
    const id = idOf(await kit.save(textPage('gone')))
    kit.service.erase([id])
    await kit.purged()
    await kit.book.flush()

    expect(kit.service.cards()).toEqual([])
    expect(await files(kit)).toBe(0)
    expect((await kitOf({ dir: kit.dir })).service.cards()).toEqual([])
    // Содержания в книге не остаётся: ни обложки, ни слов страницы.
    expect(await readFile(join(kit.dir, 'artifacts.json'), 'utf8')).not.toContain('About gone')
  })

  it('место считается со всеми версиями', async () => {
    const kit = await kitOf()
    const id = idOf(await kit.save(textPage('a')))
    const before = kit.service.cards()[0]?.size ?? 0
    await kit.save(textPage('b'), { id })

    expect(kit.service.cards()[0]?.size).toBeGreaterThan(before)
  })
})

describe('заметки к своей странице', () => {
  const words = (id: string, text: string) => ({
    id,
    uid: 'чужая метка',
    by: 'кто угодно',
    time: 5,
    text,
  })

  it('новая ветка подписана автором, что бы ни прислала страница', async () => {
    const kit = await kitOf({ now: () => 777 })
    const id = idOf(await kit.save(textPage('x')))
    const thread = 'd3b07384-d9a0-4c3e-9c3e-1c1c1c1c1c1c'
    await kit.service.act(id, {
      act: 'add',
      thread: { id: thread, at: { block: 'One' }, message: words('m1', 'fix it') },
    })
    await kit.service.act(id, { act: 'reply', threadId: thread, message: words('m2', 'done') })

    expect(kit.service.threads(id)).toMatchObject([
      {
        id: thread,
        mine: true,
        messages: [{ uid: 'owner', by: 'Max', time: 777, text: 'fix it' }, { text: 'done' }],
      },
    ])
    expect(kit.service.cards()[0]?.comments).toBe(1)

    const done: CommentAct = { act: 'resolve', threadId: thread, resolved: true }
    await kit.service.act(id, done)
    expect(kit.service.cards()[0]?.comments).toBe(0)
    await kit.service.act(id, { act: 'remove-thread', threadId: thread })
    expect(kit.service.threads(id)).toEqual([])
  })

  it('ответ ИИ подписан им и помнит это после перезапуска; страница ИИ не назовётся', async () => {
    const kit = await kitOf()
    const id = idOf(await kit.save(textPage('x')))
    const thread = 'd3b07384-d9a0-4c3e-9c3e-1c1c1c1c1c1e'
    const message = { ...words('m1', 'why?'), ai: 'codex' }
    await kit.service.act(id, {
      act: 'add',
      thread: { id: thread, at: { block: 'One' }, message },
    })
    const reply: CommentAct = { act: 'reply', threadId: thread, message: words('m2', 'done') }
    await kit.service.act(id, reply, 'claude')
    await kit.book.flush()

    const again = await kitOf({ dir: kit.dir })
    const said = again.service.threads(id)[0]?.messages ?? []
    expect(said).toMatchObject([
      { uid: 'owner', by: 'Max', text: 'why?' },
      { uid: 'owner', by: 'Claude', ai: 'claude', text: 'done' },
    ])
    expect(said[0]).not.toHaveProperty('ai')
  })

  it('длинная ветка гостей держит последнее, что влезает в запись облака', async () => {
    const kit = await kitOf()
    const id = idOf(await kit.save(textPage('Trip')))
    const messages = Array.from({ length: 100 }, (_, index) => ({
      id: `m${index}`,
      uid: 'guest',
      by: 'Лена',
      time: index,
      text: 'ж'.repeat(2000),
    }))
    kit.service.keepThreads(id, [{ id: crypto.randomUUID(), at: { block: 'One' }, messages }])
    const [record] = kit.book.records('artnote')

    expect(Buffer.byteLength(JSON.stringify(record))).toBeLessThan(60 * 1024)
    expect(kit.service.threads(id)[0]?.messages.at(-1)?.id).toBe('m99')
  })

  it('ветку чужого артефакта не тронуть', async () => {
    const kit = await kitOf()
    const [one, two] = [idOf(await kit.save(textPage('1'))), idOf(await kit.save(textPage('2')))]
    const thread = 'd3b07384-d9a0-4c3e-9c3e-1c1c1c1c1c1d'
    await kit.service.act(one, {
      act: 'add',
      thread: { id: thread, at: { block: 'One' }, message: words('m', 'x') },
    })

    await expect(kit.service.act(two, { act: 'remove-thread', threadId: thread })).rejects.toThrow()
    expect(kit.service.threads(one)).toHaveLength(1)
  })
})
