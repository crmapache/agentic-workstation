import { rm, utimes, readdir, symlink, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { isCanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'

import { textPage, artifactKit, KIT_PROJECT } from './artifact-test-kit'
import type { ArtifactKit } from './artifact-test-kit'
import { sweepWork, readCanvasBack } from './canvas-back'
import { CanvasDesk } from './canvas-desk'
import type { CanvasRequest } from './canvas-desk'
import { fakeLab, PROTOTYPE, draftFolder } from './canvas-test-kit'

let kit: ArtifactKit
let lab: ReturnType<typeof fakeLab>
let desk: CanvasDesk
const folders: string[] = []

const folder = async (files: Record<string, string | Buffer>) => {
  const path = await draftFolder(files)
  folders.push(path)

  return path
}

const request = (more: Partial<CanvasRequest> & { folder: string }): CanvasRequest => ({
  id: null,
  title: 'Card variants',
  source: null,
  base: null,
  note: '',
  author: 'claude',
  project: KIT_PROJECT,
  ...more,
})

const saved = async (more: Partial<CanvasRequest> & { folder: string }) => {
  const outcome = await desk.save(request(more))
  if (!outcome.ok) throw new Error(outcome.problems.join('\n'))

  return outcome
}

const refused = async (more: Partial<CanvasRequest> & { folder: string }) => {
  const outcome = await desk.save(request(more))

  return outcome.ok ? [] : outcome.problems
}

beforeEach(async () => {
  kit = await artifactKit()
  lab = fakeLab()
  desk = new CanvasDesk(kit.service, lab)
})

afterEach(async () => {
  await kit.dispose()
  await Promise.all(folders.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

describe('холст: сохранение', () => {
  it('встаёт на полку проекта приватным, с обложкой и без блоков', async () => {
    const { id, version } = await saved({ folder: await folder(PROTOTYPE) })
    const [card] = kit.service.cards()
    const doc = await kit.service.page(id)

    expect(card).toMatchObject({
      kind: 'canvas',
      title: 'Card variants',
      access: 'private',
      version,
    })
    expect(card?.projects).toEqual([KIT_PROJECT.path])
    expect(doc && isCanvasDoc(doc) && Object.keys(doc.files)).toEqual(['app.js', 'index.html'])
    expect(doc && isCanvasDoc(doc) && doc.cover).toMatch(/^asset:/)
  })

  it('сохраняются те байты, что видела проверка, а не то, чем папка стала потом', async () => {
    const path = await folder(PROTOTYPE)
    const { check } = lab
    lab.check = async (ask) => {
      await writeFile(join(path, 'app.js'), 'changed after the check')

      return check(ask)
    }
    const { id, version } = await saved({ folder: path })
    const doc = await kit.service.page(id)
    const src = doc && isCanvasDoc(doc) ? (doc.files['app.js'] ?? '') : ''
    const file = await kit.contents.asset(version, src)

    expect(await readFile(file?.path ?? '', 'utf8')).toBe(PROTOTYPE['app.js'])
  })

  it('сломанная страница не сохраняется, полка о ней не знает', async () => {
    lab.answer.problems = ['script error: x is not defined']

    expect(await refused({ folder: await folder(PROTOTYPE) })).toEqual(lab.answer.problems)
    expect(kit.service.cards()).toEqual([])
  })

  it('название без аргумента - из <title> страницы', async () => {
    await saved({ folder: await folder(PROTOTYPE), title: null })

    expect(kit.service.cards()[0]?.title).toBe('Card variants')
  })

  it('те же файлы второй версии не заводят, даже если обложка нарисовалась иначе', async () => {
    const path = await folder(PROTOTYPE)
    const { id, version } = await saved({ folder: path })
    lab.answer.cover = Buffer.from('another picture')
    const again = await saved({ folder: path, id, base: version })

    expect(again).toMatchObject({ version, isSame: true })
    expect(kit.service.versions(id)).toHaveLength(1)
  })

  it('правка поверх чужой версии - отказ с версией, которую надо прочитать', async () => {
    const { id, version } = await saved({ folder: await folder(PROTOTYPE) })
    const second = await saved({
      folder: await folder({ ...PROTOTYPE, 'app.js': 'b' }),
      id,
      base: version,
    })
    const [problem] = await refused({
      folder: await folder({ ...PROTOTYPE, 'app.js': 'c' }),
      id,
      base: version,
    })

    expect(problem).toContain(second.version)
    expect(await refused({ folder: await folder(PROTOTYPE), id })).toEqual([
      expect.stringContaining('"base"'),
    ])
    expect(kit.service.versions(id).map(({ number }) => number)).toEqual([2, 1])
  })

  it('чужая версия, вставшая во время проверки, не затирается', async () => {
    const { id, version } = await saved({ folder: await folder(PROTOTYPE) })
    const theirs = await folder({ ...PROTOTYPE, 'app.js': 'theirs' })
    const mine = await folder({ ...PROTOTYPE, 'app.js': 'mine' })
    const { check } = lab
    let isFirst = true
    lab.check = async (ask) => {
      if (isFirst) {
        isFirst = false
        await saved({ folder: theirs, id, base: version })
      }

      return check(ask)
    }

    expect(await refused({ folder: mine, id, base: version })).toHaveLength(1)
    expect(kit.service.versions(id)).toHaveLength(2)
  })

  it('версия, вставшая, пока файлы ложились на диск, не затирается, а чужих файлов не остаётся', async () => {
    const { id, version } = await saved({ folder: await folder(PROTOTYPE) })
    const put = kit.store.stageBytes.bind(kit.store)
    let isFirst = true
    kit.store.stageBytes = async (name, bytes) => {
      if (isFirst) {
        isFirst = false
        kit.book.write(id, { version: 'theirs' })
      }

      return put(name, bytes)
    }
    const mine = { folder: await folder({ ...PROTOTYPE, 'app.js': 'mine' }), id, base: version }

    expect(await refused(mine)).toEqual([expect.stringContaining('theirs')])
    const alive = kit.book
      .records('artfile')
      .filter(({ fields }) => fields['deleted']?.[0] !== true)
    // index.html, app.js, обложка и содержание первой версии.
    expect(alive).toHaveLength(4)
  })

  it('страница и холст друг друга не заменяют', async () => {
    const page = await kit.save(textPage('Plan'))
    const canvas = await saved({ folder: await folder(PROTOTYPE) })
    const pageId = page.ok ? page.id : ''

    expect(await refused({ folder: await folder(PROTOTYPE), id: pageId, base: 'x' })).toEqual([
      expect.stringContaining('page of blocks'),
    ])
    expect(await kit.save(textPage('Plan'), { id: canvas.id })).toMatchObject({
      ok: false,
      problems: [expect.stringContaining('canvas_save')],
    })
  })

  it('тридцать версий остаются, номера не сдвигаются', async () => {
    let base = await saved({ folder: await folder(PROTOTYPE) })
    const { id } = base
    for (let step = 2; step <= 32; step += 1) {
      base = await saved({
        folder: await folder({ ...PROTOTYPE, 'app.js': `step ${step}` }),
        id,
        base: base.version,
      })
    }
    const numbers = kit.service.versions(id).map(({ number }) => number)

    expect(numbers).toHaveLength(30)
    expect([numbers[0], numbers.at(-1)]).toEqual([32, 3])
  })
})

describe('холст: папка', () => {
  it('служебное и ссылки пропускаются, чужой тип и ключи - отказ', async () => {
    const path = await folder({ ...PROTOTYPE, '.DS_Store': 'x', 'app.js.map': '{}' })
    await symlink('/etc/hosts', join(path, 'hosts.txt'))
    const { id } = await saved({ folder: path })
    const doc = await kit.service.page(id)

    expect(doc && isCanvasDoc(doc) && Object.keys(doc.files)).toEqual(['app.js', 'index.html'])
    expect(await refused({ folder: await folder({ ...PROTOTYPE, 'run.exe': 'x' }) })).toEqual([
      expect.stringContaining('run.exe'),
    ])
    expect(await refused({ folder: await folder({ ...PROTOTYPE, 'server.key': 'x' }) })).toEqual([
      expect.stringContaining('keys'),
    ])
  })

  it('пустые стили - обычное дело, пустая картинка - отказ, и мусора после отказа нет', async () => {
    const { id } = await saved({ folder: await folder({ ...PROTOTYPE, 'z.css': '' }) })
    const doc = await kit.service.page(id)
    const before = kit.book.records('artfile').length

    expect(doc && isCanvasDoc(doc) && 'z.css' in doc.files).toBe(true)
    expect(await refused({ folder: await folder({ ...PROTOTYPE, 'a.png': '' }) })).toEqual([
      expect.stringContaining('empty'),
    ])
    expect(kit.book.records('artfile')).toHaveLength(before)
  })

  it('имя файла с «й» находится, как бы его ни записал Mac', async () => {
    const { id } = await saved({
      folder: await folder({ ...PROTOTYPE, ['новый.svg'.normalize('NFD')]: '<svg/>' }),
    })
    const doc = await kit.service.page(id)

    expect(doc && isCanvasDoc(doc) && 'новый.svg'.normalize('NFC') in doc.files).toBe(true)
  })

  it('без index.html и по пути, которого нет, - отказ словами', async () => {
    expect(await refused({ folder: await folder({ 'app.js': 'x' }) })).toEqual([
      expect.stringContaining('index.html'),
    ])
    expect(await refused({ folder: '/no/such/folder' })).toEqual([
      expect.stringContaining('no such folder'),
    ])
  })
})

describe('холст: обратно агенту', () => {
  it('страница и исходники возвращаются папками, зависимости и сборка в исходники не идут', async () => {
    const source = await folder({
      'main.tsx': 'export {}',
      'styles/card.scss': '.card {}',
      'node_modules/react/index.js': 'x',
      'dist/index.html': 'x',
    })
    const { id, version } = await saved({ folder: await folder(PROTOTYPE), source })
    const doc = await kit.service.page(id)
    if (!doc || !isCanvasDoc(doc)) throw new Error('не холст')
    const back = await readCanvasBack(kit.contents, {
      id,
      version,
      doc,
      dir: join(kit.dir, 'work'),
    })
    if (back?.kind !== 'canvas' || !back.source) throw new Error('исходников нет')

    expect(await readFile(join(back.folder, 'app.js'), 'utf8')).toBe(PROTOTYPE['app.js'])
    expect(await readFile(join(back.source, 'styles/card.scss'), 'utf8')).toBe('.card {}')
    await expect(readFile(join(back.source, 'node_modules/react/index.js'))).rejects.toThrow()
    await expect(readFile(join(back.source, 'dist/index.html'))).rejects.toThrow()
  })

  it('исходники были, а с новой версией их не дали - агенту об этом говорят', async () => {
    const source = await folder({ 'main.tsx': 'export {}' })
    const first = await saved({ folder: await folder(PROTOTYPE), source })
    const next = { folder: await folder({ ...PROTOTYPE, 'app.js': 'b' }), id: first.id }
    const second = await saved({ ...next, base: first.version })

    expect(first.lostSource).toBeUndefined()
    expect(second.lostSource).toBe(true)
    expect((await saved({ ...next, source, base: second.version })).lostSource).toBeUndefined()
  })

  it('рабочая папка живёт, пока в ней правят, а брошенная уходит', async () => {
    const work = await folder({ 'canvas-old/page/a.js': 'a', 'canvas-live/page/a.js': 'a' })
    const long = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000)
    for (const path of ['canvas-old', 'canvas-live'])
      for (const part of ['', '/page', '/page/a.js'])
        await utimes(join(work, path + part), long, long)
    await writeFile(join(work, 'canvas-live/page/a.js'), 'edited')
    await sweepWork(work)

    expect(await readdir(work)).toEqual(['canvas-live'])
  })

  it('копия холста с длинным названием открывается', async () => {
    const { id } = await saved({ folder: await folder(PROTOTYPE), title: 'x'.repeat(140) })
    const copy = await kit.service.duplicate(id, (title) => `${title} (copy)`)
    kit.contents['recent'].clear()

    expect(await kit.service.page(copy ?? '')).not.toBeNull()
  })

  it('прежнюю версию смотрят, не возвращая; копия - свой холст', async () => {
    const first = await saved({ folder: await folder(PROTOTYPE) })
    const second = await saved({
      folder: await folder({ ...PROTOTYPE, 'app.js': 'b' }),
      id: first.id,
      base: first.version,
    })
    const copy = await kit.service.duplicate(first.id, (title) => `${title} (copy)`)

    expect(kit.service.hasVersion(first.id, first.version)).toBe(true)
    expect(kit.service.hasVersion(copy ?? '', first.version)).toBe(false)
    expect(await kit.service.restore(first.id, first.version)).toBe(true)
    expect(kit.service.row(first.id)?.version).not.toBe(second.version)
    expect(kit.service.row(copy ?? '')).toMatchObject({
      kind: 'canvas',
      title: 'Card variants (copy)',
    })
  })
})
