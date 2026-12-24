import { rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, basename } from 'node:path'

import { FileStore } from '../cloud/file-store'
import { CloudFileSync } from '../cloud/file-sync'
import { RecordBook } from '../cloud/record-book'
import type { StoredBook } from '../cloud/record-book'
import { JsonFile } from '../storage/json-file'
import { ProjectPlaces } from '../workspace/project-places'
import { ArtifactContents } from './artifact-contents'
import { ArtifactOwners } from './artifact-owners'
import { ARTIFACT_KINDS } from './artifact-records'
import type { ArtifactRecordKind } from './artifact-records'
import type { SaveRequest } from './artifact-service'
import { ArtifactService } from './artifact-service'
import { fileShelfOf } from './artifact-shelf'

/** Проекты одного компьютера: открытые, недавние, их origin и папки, которых на диске нет. */
export type KitProjects = {
  open: string[]
  recent?: string[]
  remotes?: Record<string, string>
  gone?: string[]
}

export const KIT_HOME = '/home/.aw/home'
export const KIT_PROJECT = { name: 'app', path: '/work/app' }

const refOf = (rootPath: string) => ({ name: basename(rootPath), rootPath })

/** Артефакты одного компьютера для проверок: настоящая книга и файлы во временной папке. */
export const artifactKit = async (
  setup: { dir?: string; now?: () => number; projects?: KitProjects } = {},
) => {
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
  const projects = setup.projects ?? { open: [KIT_PROJECT.path] }
  let askedAt = 0
  const owners = new ArtifactOwners({
    book,
    places: new ProjectPlaces(
      () => KIT_HOME,
      // Каждый вопрос - позже срока памяти: origin в проверках появляется на ходу.
      () => (askedAt += 120_000),
      (path) => Promise.resolve(projects.remotes?.[path] ?? null),
    ),
    projects: () => ({
      projects: [
        { ...refOf(KIT_HOME), id: KIT_HOME, home: true as const },
        ...projects.open.map((path) => ({ ...refOf(path), id: path })),
      ],
      recentProjects: (projects.recent ?? []).map(refOf),
    }),
    exists: (path) => !projects.gone?.includes(path),
  })
  await owners.refresh()
  let purged: Promise<void> = Promise.resolve()
  const service = new ArtifactService({
    book,
    contents,
    facts: {
      problem: (id) => sync.facts().problem(id),
      linkOf: (slug) => `https://pages.test/${slug}`,
      projectsOf: (row) => owners.openPathsOf(row),
    },
    ownerOf: (project) => owners.ownerOf(project),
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
    projects,
    owners,
    service,
    save: (page: unknown, more: Partial<SaveRequest> = {}) =>
      service.save({
        id: null,
        page,
        note: '',
        author: 'claude',
        palette: null,
        project: KIT_PROJECT,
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
