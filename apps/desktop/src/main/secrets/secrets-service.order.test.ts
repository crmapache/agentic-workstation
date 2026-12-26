import { it, expect, describe } from 'vitest'

import { APP, OTHER, loginDraft, secretsKit } from './secret-test-kit'

type Kit = Awaited<ReturnType<typeof secretsKit>>

const titlesOf = async (kit: Kit) =>
  (await kit.service.view(APP)).entries.map((entry) => entry.title)

/** Три входа раздела проекта: по алфавиту они стоят Bank, GitHub, Mail. */
const threeOf = async (kit: Kit, folder: string | null = null) => ({
  mail: await kit.save(loginDraft({ title: 'Mail', folder })),
  bank: await kit.save(loginDraft({ title: 'Bank', folder })),
  github: await kit.save(loginDraft({ title: 'GitHub', folder })),
})

const folderIn = async (kit: Kit, name: string) => {
  const outcome = await kit.service.saveFolder(APP, { id: null, scope: 'project', name })

  if (!outcome.ok || !outcome.id) throw new Error('папка не завелась')

  return outcome.id
}

describe('SecretsService order and favorites (ADR 0292)', () => {
  it('puts an entry where it was dropped and keeps the place on disk', async () => {
    const kit = await secretsKit()
    const { mail, bank, github } = await threeOf(kit)

    expect(await titlesOf(kit)).toEqual(['Bank', 'GitHub', 'Mail'])

    const outcome = await kit.service.move(APP, mail, bank)

    expect(outcome.ok && outcome.view.entries.map((entry) => entry.id)).toEqual([
      mail,
      bank,
      github,
    ])

    await kit.service.move(APP, bank, null)
    expect(await titlesOf(kit)).toEqual(['Mail', 'GitHub', 'Bank'])

    await kit.book.flush()

    const again = await secretsKit({ dir: kit.dir })

    expect(await titlesOf(again)).toEqual(['Mail', 'GitHub', 'Bank'])
  })

  it('a move sends one change to the window, not one per entry', async () => {
    const kit = await secretsKit()
    const { bank } = await threeOf(kit)
    const changes: string[] = []

    kit.book.onChange((change) => changes.push(change))
    await kit.service.move(APP, bank, null)

    expect(changes).toEqual(['local'])
  })

  it('moves only inside its own group and refuses a neighbour from another one', async () => {
    const kit = await secretsKit()
    const work = await folderIn(kit, 'Work')
    const inside = await threeOf(kit, work)
    const outside = await kit.save(loginDraft({ title: 'Loose' }))
    const shared = await kit.save(loginDraft({ title: 'Shared', scope: 'everywhere' }))
    const refused = { ok: false, code: 'notFound' }

    expect(await kit.service.move(APP, inside.mail, outside)).toEqual(refused)
    expect(await kit.service.move(APP, outside, shared)).toEqual(refused)
    expect(await kit.service.move(OTHER, inside.mail, inside.bank)).toEqual(refused)
    expect(kit.book.all().every((entry) => entry.rank === '')).toBe(true)
  })

  it('an entry that changed its folder forgets the place it had in the old one', async () => {
    const kit = await secretsKit()
    const work = await folderIn(kit, 'Work')
    const { mail, bank } = await threeOf(kit)

    await kit.service.move(APP, mail, bank)
    await kit.save(loginDraft({ id: mail, title: 'Mail 2', password: undefined }))
    expect(kit.book.get(mail)?.rank).not.toBe('')

    await kit.save(loginDraft({ id: mail, title: 'Mail', folder: work, password: undefined }))
    expect(kit.book.get(mail)).toMatchObject({ rank: '', password: 'hunter2-Very$ecret' })
  })

  it('entries of a deleted folder join the section in alphabetical order', async () => {
    const kit = await secretsKit()
    const work = await folderIn(kit, 'Work')
    const { mail, bank } = await threeOf(kit, work)

    await kit.save(loginDraft({ title: 'Aws' }))
    await kit.service.move(APP, mail, bank)
    await kit.service.removeFolder(APP, work)

    expect(await titlesOf(kit)).toEqual(['Aws', 'Bank', 'GitHub', 'Mail'])
  })

  it('the star goes on and off, and neither it nor a move counts as an edit', async () => {
    let time = 1_000
    const kit = await secretsKit({ now: () => time })
    const { mail, bank } = await threeOf(kit)
    const starOf = async () =>
      (await kit.service.view(APP)).entries.find((entry) => entry.id === mail)?.favorite
    const editedAt = kit.book.get(mail)?.updatedAt

    expect(await starOf()).toBe(false)

    time = 5_000_000
    await kit.service.setFavorite(APP, mail, true)
    await kit.service.move(APP, mail, bank)

    expect(await starOf()).toBe(true)
    expect(kit.book.get(mail)?.updatedAt).toBe(editedAt)

    // Правка из формы звезды и места не знает - и не снимает их.
    await kit.save(loginDraft({ id: mail, title: 'Mail', password: undefined }))
    expect(kit.book.get(mail)).toMatchObject({ favorite: true })
    expect(await titlesOf(kit)).toEqual(['Mail', 'Bank', 'GitHub'])

    await kit.service.setFavorite(APP, mail, false)
    expect(await starOf()).toBe(false)
    expect(await kit.service.setFavorite(APP, 'nope', true)).toEqual({
      ok: false,
      code: 'notFound',
    })
  })
})
