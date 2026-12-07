import { it, expect, describe } from 'vitest'

import type { SecretFolderDraft } from '@shared/secrets'

import { SecretError } from './secret-access'
import { APP, HOME, OTHER, loginDraft, secretsKit } from './secret-test-kit'

type Kit = Awaited<ReturnType<typeof secretsKit>>

const caller = { projectPath: APP, conversationId: 'chat-1' }

/** Сохранить папку и вернуть id: отказ - исключение. */
const saveFolder = async (kit: Kit, draft: Partial<SecretFolderDraft>, projectPath = APP) => {
  const outcome = await kit.service.saveFolder(projectPath, {
    id: null,
    scope: 'project',
    name: 'Work',
    ...draft,
  })

  if (!outcome.ok || !outcome.id) throw new Error(`отказ ${outcome.ok ? 'без id' : outcome.code}`)

  return outcome.id
}

const codeOf = async (kit: Kit, draft: Partial<SecretFolderDraft>) => {
  const outcome = await kit.service.saveFolder(APP, {
    id: null,
    scope: 'project',
    name: 'Work',
    ...draft,
  })

  return outcome.ok ? 'ok' : outcome.code
}

describe('SecretsService folders', () => {
  it('a project folder is seen only in its project, a shared one everywhere', async () => {
    const kit = await secretsKit()

    await saveFolder(kit, { name: 'Banks' })
    await saveFolder(kit, { name: 'Shared', scope: 'everywhere' })

    const names = async (path: string) =>
      (await kit.service.view(path)).folders.map((one) => `${one.scope}:${one.name}`)

    expect(await names(APP)).toEqual(['project:Banks', 'everywhere:Shared'])
    expect(await names(OTHER)).toEqual(['everywhere:Shared'])
    expect(await names(HOME)).toEqual(['everywhere:Shared'])
  })

  it('puts an entry into a folder of its own section only', async () => {
    const kit = await secretsKit()
    const work = await saveFolder(kit, {})
    const shared = await saveFolder(kit, { name: 'Shared', scope: 'everywhere' })
    const id = await kit.save(loginDraft({ folder: work }))

    expect((await kit.service.view(APP)).entries[0]?.folder).toBe(work)

    const elsewhere = await kit.service.save(APP, loginDraft({ folder: shared }))
    const unknown = await kit.service.save(APP, loginDraft({ folder: 'nope' }))

    expect(elsewhere).toEqual({ ok: false, code: 'badFolder' })
    expect(unknown).toEqual({ ok: false, code: 'badFolder' })

    await kit.save(loginDraft({ id, scope: 'everywhere', folder: shared, password: undefined }))

    expect((await kit.service.view(OTHER)).entries[0]?.folder).toBe(shared)
  })

  it('a name repeats only in another section; renaming keeps the same folder', async () => {
    const kit = await secretsKit()
    const work = await saveFolder(kit, {})

    expect(await codeOf(kit, { name: ' work ' })).toBe('folderExists')
    expect(await codeOf(kit, { name: 'Work', scope: 'everywhere' })).toBe('ok')
    expect(await codeOf(kit, { name: '  ' })).toBe('folderName')
    expect(await codeOf(kit, { id: work, name: 'WORK' })).toBe('ok')
    expect(await codeOf(kit, { id: 'nope', name: 'X' })).toBe('notFound')
    expect((await kit.service.view(APP)).folders.find((one) => one.id === work)?.name).toBe('WORK')
  })

  it('deleting a folder keeps its entries, now without a folder', async () => {
    const kit = await secretsKit()
    const work = await saveFolder(kit, {})
    const id = await kit.save(loginDraft({ folder: work }))

    expect((await kit.service.removeFolder(APP, work)).ok).toBe(true)

    const view = await kit.service.view(APP)

    expect(view.folders).toEqual([])
    expect(view.entries.map((entry) => [entry.id, entry.folder])).toEqual([[id, null]])
    expect(kit.book.get(id)?.password).toBe('hunter2-Very$ecret')
    expect(await kit.service.removeFolder(OTHER, work)).toEqual({ ok: false, code: 'notFound' })
  })

  it('an entry whose folder was deleted on another computer shows without a folder', async () => {
    const kit = await secretsKit()
    const work = await saveFolder(kit, {})

    await kit.save(loginDraft({ folder: work }))
    kit.book.write(work, { deleted: true })

    expect((await kit.service.view(APP)).entries[0]?.folder).toBeNull()
  })

  it('keeps folders apart from entries on disk', async () => {
    const kit = await secretsKit()
    const work = await saveFolder(kit, {})

    await kit.save(loginDraft({ folder: work }))
    await kit.book.flush()

    const again = await secretsKit({ dir: kit.dir })

    expect(again.book.folders().map((one) => one.name)).toEqual(['Work'])
    expect(again.book.all().map((entry) => entry.title)).toEqual(['GitHub'])
    expect(again.book.get(work)).toBeNull()
  })

  it('the AI sees folders and puts a new entry into one by name', async () => {
    const kit = await secretsKit()
    const work = await saveFolder(kit, {})

    await kit.save(loginDraft({ folder: work }))

    const listed = await kit.access.list(caller)

    expect(listed.folders).toEqual([{ name: 'Work', scope: 'project' }])
    expect(listed.entries[0]).toMatchObject({ title: 'GitHub', folder: 'Work' })

    const request = {
      title: 'Linear',
      urls: ['linear.app'],
      username: '',
      length: 20,
      everywhere: false,
    }
    const made = await kit.access.generate(caller, { ...request, folder: 'work' })

    expect(kit.book.get(made.id)?.folder).toBe(work)
    await expect(kit.access.generate(caller, { ...request, folder: 'Banks' })).rejects.toThrow(
      SecretError,
    )
  })
})
