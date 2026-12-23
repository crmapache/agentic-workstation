import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { it, expect, afterEach } from 'vitest'

import { freeUp, bigItems } from './account-space'
import { textPage, artifactKit } from './artifacts/artifact-test-kit'
import type { ArtifactKit } from './artifacts/artifact-test-kit'
import { FileStore } from './cloud/file-store'
import { isErased } from './tracker/tracker-file-parts'
import { trackerKit } from './tracker/tracker-test-kit'

let pages: ArtifactKit
let close: () => Promise<void> = () => Promise.resolve()

afterEach(async () => {
  await close()
  await pages.dispose()
})

it('крупное - файлы карточек и страницы по размеру; удалённое навсегда остаётся строкой комментария', async () => {
  pages = await artifactKit()
  const store = new FileStore(join(pages.dir, 'tracker-files'))
  const kit = await trackerKit({ files: store })
  close = () => kit.service.close()
  const projectId = await kit.make({ kind: 'project.create', title: 'P' })
  const flowId = await kit.make({ kind: 'flow.create', projectId, title: 'F' })
  const groupId = await kit.make({ kind: 'group.create', flowId, title: 'G' })
  const cardId = await kit.make({ kind: 'card.create', groupId, fields: { title: 'Задача' } })
  const staged = async (name: string, size: number) => {
    const path = join(pages.dir, name)
    await writeFile(path, Buffer.alloc(size))

    return store.stageFrom(path)
  }
  const files = [await staged('video.mp4', 900_000), await staged('note.txt', 10)]
  const fileIds = files.map((file) => file.id)
  await kit.make({ kind: 'comment.create', cardId, text: 'Запись', fileIds })
  const saved = await pages.save(textPage('Отчёт', { lead: 'x'.repeat(900) }))
  const owners = { tracker: kit.book, artifacts: pages.service, now: () => 5 }

  // Мелочь ради места не удаляют: ни записка, ни страница на килобайт в список не попали.
  expect(bigItems(owners)).toMatchObject([{ kind: 'file', title: 'video.mp4', card: 1 }])

  freeUp(owners, [files[0]?.id ?? '', saved.ok ? saved.id : ''])
  const record = kit.book.get(files[0]?.id ?? '')
  expect(record && isErased(record)).toBe(true)
  expect(bigItems(owners)).toEqual([])
  expect(pages.service.cards()).toEqual([])
})
