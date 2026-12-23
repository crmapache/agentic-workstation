import { rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FileStore } from '../cloud/file-store'
import { CloudFileSync } from '../cloud/file-sync'
import { RecordBook } from '../cloud/record-book'
import type { StoredBook } from '../cloud/record-book'
import { JsonFile } from '../storage/json-file'
import { ArtifactContents } from './artifact-contents'
import { ARTIFACT_KINDS } from './artifact-records'
import type { ArtifactRecordKind } from './artifact-records'
import type { SaveRequest } from './artifact-service'
import { ArtifactService } from './artifact-service'
import { fileShelfOf } from './artifact-shelf'

/** Артефакты одного компьютера для проверок: настоящая книга и файлы во временной папке. */
export const artifactKit = async (setup: { dir?: string; now?: () => number } = {}) => {
  const dir = setup.dir ?? (await mkdtemp(join(tmpdir(), 'aw-artifacts-')))
  const book = await RecordBook.load<ArtifactRecordKind>({
    file: new JsonFile<StoredBook<ArtifactRecordKind>>(join(dir, 'artifacts.json')),
    kinds: ARTIFACT_KINDS,
    label: 'artifacts',
    parentField: 'artifact',
    ...(setup.now && { now: setup.now }),
  })
  const store = new FileStore(join(dir, 'files'))
  await store.scan()
  const sync = new CloudFileSync({
    shelf: fileShelfOf(book),
    store,
    onChange: () => undefined,
    keepMs: 0,
    pool: 'artifacts',
    label: 'artifacts',
  })
  const contents = new ArtifactContents(book, store, sync)
  let purged: Promise<void> = Promise.resolve()
  const service = new ArtifactService({
    book,
    contents,
    facts: {
      problem: (id) => sync.facts().problem(id),
      linkOf: (slug) => `https://pages.test/${slug}`,
    },
    ownerName: () => 'Max',
    purge: () => {
      purged = purged.then(() => sync.purge())
    },
    onChange: () => undefined,
    ...(setup.now && { now: setup.now }),
  })

  return {
    dir,
    book,
    store,
    sync,
    contents,
    service,
    save: (page: unknown, more: Partial<SaveRequest> = {}) =>
      service.save({
        id: null,
        page,
        note: '',
        author: 'claude',
        palette: null,
        project: null,
        ...more,
      }),
    purged: () => purged,
    dispose: async () => {
      sync.stop()
      await book.flush()
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 })
    },
  }
}

export type ArtifactKit = Awaited<ReturnType<typeof artifactKit>>

export const textPage = (title: string, more: Record<string, unknown> = {}) => ({
  title,
  lead: 'Lead',
  blocks: [{ type: 'section', title: 'One', blocks: [{ type: 'text', text: `About ${title}` }] }],
  ...more,
})
