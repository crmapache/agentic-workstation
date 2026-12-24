import { it, expect, describe, afterEach } from 'vitest'

import type { ArtifactKit, KitProjects } from './artifact-test-kit'
import { KIT_HOME, textPage, artifactKit } from './artifact-test-kit'

const APP = '/work/app'
const SITE = '/work/site'
const ORIGIN = 'github.com/me/app'

const kits: ArtifactKit[] = []
const kitOf = async (projects: KitProjects) => {
  const kit = await artifactKit({ projects })
  kits.push(kit)

  return kit
}
afterEach(() => Promise.all(kits.splice(0).map((kit) => kit.dispose())))

const pageIn = async (kit: ArtifactKit, path: string, title = 'Page') => {
  const saved = await kit.save(textPage(title), { project: { name: title, path } })
  if (!saved.ok) throw new Error(saved.problems.join('\n'))

  return saved.id
}
const rowOf = (kit: ArtifactKit, id: string) => {
  const row = kit.service.row(id)
  if (!row) throw new Error('Страницы нет')

  return row
}
const shelfOf = (kit: ArtifactKit, path: string) =>
  kit.service.cards().flatMap((card) => (card.projects.includes(path) ? [card.title] : []))

describe('чья страница', () => {
  it('стоит только на полке своего проекта, Home - такой же проект', async () => {
    const kit = await kitOf({ open: [APP, SITE] })
    await pageIn(kit, APP, 'App page')
    await pageIn(kit, KIT_HOME, 'Home page')

    expect(shelfOf(kit, APP)).toEqual(['App page'])
    expect(shelfOf(kit, KIT_HOME)).toEqual(['Home page'])
    expect(shelfOf(kit, SITE)).toEqual([])
  })

  it('на другом компьютере проект узнаётся по origin, а не по пути', async () => {
    const kit = await kitOf({
      open: ['/Users/me/code/app', SITE],
      remotes: { '/Users/me/code/app': ORIGIN, [APP]: ORIGIN },
      gone: [APP],
    })
    const id = await pageIn(kit, APP)

    expect(kit.service.cards()[0]?.projects).toEqual(['/Users/me/code/app'])
    expect(await kit.owners.pathOf(rowOf(kit, id))).toBe('/Users/me/code/app')
  })

  it('соседняя папка с тем же именем - другой проект, а перенесённая - тот же', async () => {
    const kit = await kitOf({ open: ['/old/app'] })
    await pageIn(kit, APP)
    expect(shelfOf(kit, '/old/app')).toEqual([])

    kit.projects.gone = [APP]
    expect(shelfOf(kit, '/old/app')).toEqual(['Page'])
  })

  it('проект закрыли - страница ни на чьей полке, но её папку находим; нет папки - null', async () => {
    const kit = await kitOf({ open: [APP], recent: ['/moved/app'] })
    const id = await pageIn(kit, APP)
    kit.projects.open = [SITE]
    await kit.owners.refresh()

    expect(kit.service.cards()[0]?.projects).toEqual([])
    expect(await kit.owners.pathOf(rowOf(kit, id))).toBe(APP)
    kit.projects.gone = [APP]
    expect(await kit.owners.pathOf(rowOf(kit, id))).toBe('/moved/app')
    kit.projects.recent = []
    expect(await kit.owners.pathOf(rowOf(kit, id))).toBeNull()
  })

  it('страницам без места его даёт открытый проект; origin уточняет имя папки, обратно - нет', async () => {
    const kit = await kitOf({ open: [APP] })
    const id = await pageIn(kit, APP)
    kit.book.write(id, { place: '' })
    await kit.owners.refresh()
    expect(rowOf(kit, id).place).toBe('folder:app')

    kit.projects.remotes = { [APP]: ORIGIN }
    await kit.owners.refresh()
    expect(rowOf(kit, id).place).toBe(`remote:${ORIGIN}`)

    kit.projects.remotes = { [APP]: 'github.com/other/app' }
    await kit.owners.refresh()
    expect(rowOf(kit, id).place).toBe(`remote:${ORIGIN}`)
  })

  it('прежняя страница без проекта - в Home', async () => {
    const kit = await kitOf({ open: [APP] })
    const id = await pageIn(kit, APP)
    kit.book.write(id, { project: '', projectPath: '', place: '' })

    expect(shelfOf(kit, KIT_HOME)).toEqual(['Page'])
    expect(shelfOf(kit, APP)).toEqual([])
  })

  it('копия страницы - в том же проекте', async () => {
    const kit = await kitOf({ open: [APP, SITE] })
    await kit.service.duplicate(await pageIn(kit, SITE), (title) => `${title} (copy)`)

    expect(shelfOf(kit, SITE).sort()).toEqual(['Page', 'Page (copy)'])
  })
})
