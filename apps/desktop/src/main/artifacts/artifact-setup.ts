import { readFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { join } from 'node:path'

import type { ArtifactAccess, ArtifactsState, ArtifactShareOutcome } from '@shared/artifacts'
import { HOUR_MS } from '@shared/time-units'

import { pageLink, PAGES_URL } from '@agentic-workstation/cloud-protocol/pages-api'
import { isCanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'

import type { CloudPages } from '../cloud/cloud-pages'
import type { CloudFiles } from '../cloud/cloud-parts'
import { FileStore } from '../cloud/file-store'
import { CloudFileSync } from '../cloud/file-sync'
import { RecordBook } from '../cloud/record-book'
import type { StoredBook } from '../cloud/record-book'
import { broadcast } from '../ipc/broadcast'
import { JsonFile } from '../storage/json-file'
import { openExternalWeb } from '../window/open-external'
import type { ProjectPlaces } from '../workspace/project-places'
import type { WorkspaceService } from '../workspace/workspace-service'
import { BrowserPages } from './artifact-browser'
import { ArtifactContents } from './artifact-contents'
import { ArtifactOwners } from './artifact-owners'
import { pageDataOf } from './artifact-page-data'
import { servePages } from './artifact-pages'
import type { PagesHost } from './artifact-pages'
import { ARTIFACT_KINDS } from './artifact-records'
import type { ArtifactBook, ArtifactRecordKind } from './artifact-records'
import { ArtifactService } from './artifact-service'
import { fileShelfOf } from './artifact-shelf'
import { ArtifactSiteDesk } from './artifact-site'
import type { GuestWords, StoredSite } from './artifact-site'
import { artifactWriter } from './artifact-writer'
import type { ArtifactWriter, ArtifactWriterHost } from './artifact-writer'
import { CanvasDesk } from './canvas-desk'
import { CanvasLab } from './canvas-lab'

/** Пачка перемен (файл дошёл до облака, версия, обложка) - одним событием окну. */
const TELL_MS = 60
/** Как часто смотреть, не вышел ли в корзине чей-то срок: IDE не закрывают неделями. */
const TRASH_CHECK_MS = HOUR_MS

export type ArtifactsRuntime = {
  service: ArtifactService
  contents: ArtifactContents
  /** Холсты: проверка черновика и сохранение. */
  canvases: CanvasDesk
  owners: ArtifactOwners
  writer: ArtifactWriter
  /** Книга артефактов - облаку вместе с трекером и хранилищем. */
  book: ArtifactBook
  state: () => ArtifactsState
  /** Открыть страницу на виде её проекта (ADR 0282); false - страницы больше нет. */
  open: (id: string, comments: boolean) => Promise<boolean>
  /**
   * Открыть страницу в браузере человека (ADR 0283): публичную - по её ссылке, приватную - с этого
   * компьютера. version - открыть прежнюю версию, null - показанную. false - её байтов здесь ещё нет.
   */
  openInBrowser: (id: string, version: string | null) => Promise<boolean>
  /** Обложка холста (ADR 0315) картинкой; null - её нет или байты ещё не здесь. */
  cover: (id: string, version: string) => Promise<string | null>
  /** Проекты открыли или закрыли: у страниц поменялись полки. */
  projectsChanged: () => void
  /** Открыть страницу всем, закрыть или поменять, пишут ли гости (ADR 0279). */
  share: (id: string, access: ArtifactAccess, guests: boolean) => Promise<ArtifactShareOutcome>
  /** Облако поднялось: файлы и публичные страницы идут через него. */
  connect: (cloud: ArtifactCloud) => void
  /** Книга сверена с облаком на момент startedAt. */
  synced: (startedAt: number) => void
  /** Копия книги могла устареть: до новой сверки публичные страницы не трогаются. */
  stale: () => void
  /** Скачать содержание и картинки, которых здесь нет, - перед сменой аккаунта; сколько не вышло. */
  gatherFiles: () => Promise<number>
  /** Убрать удалённое из облака сейчас: человек освобождает место. */
  purge: () => Promise<void>
  /** Гости написали: счётчик комментариев от облака. */
  guestsWrote: (revision: number) => void
  shutdown: () => Promise<void>
}

/** Что артефактам нужно от облака: части файлов, публичные страницы и вход по почте. */
export type ArtifactCloud = {
  files: () => CloudFiles | null
  pages: () => CloudPages | null
  hasEmail: () => boolean
}

/** Адрес публичных страниц: проверки подставляют свой сервер. */
const pagesUrl = () => process.env.AGENTIC_WORKSTATION_PAGES_URL || PAGES_URL

/**
 * Артефакты IDE (ADR 0278): книга облака, файлы страниц, служба, фоновая запись и адрес страниц для
 * окна. Публичная сторона подключается отдельно (artifact-site.ts).
 */
export const startArtifacts = async (setup: {
  dataDir: string
  workspace: Pick<WorkspaceService, 'getState' | 'openProject'>
  places: ProjectPlaces
  ask: ArtifactWriterHost['ask']
  /** Имя автора в комментариях из настроек; пусто - имя из системы. */
  authorName: () => string
  /** Гость написал к публичной странице: одно уведомление на страницу. */
  onGuestWords: (words: GuestWords, projectPath: string | null) => void
  /** У каких страниц ещё есть непрочитанные слова: уведомления об остальных больше не нужны. */
  onFresh: (ids: ReadonlySet<string>) => void
}): Promise<ArtifactsRuntime> => {
  const book = await RecordBook.load<ArtifactRecordKind>({
    file: new JsonFile<StoredBook<ArtifactRecordKind>>(join(setup.dataDir, 'artifacts.json'), {
      mode: 0o600,
    }),
    kinds: ARTIFACT_KINDS,
    label: 'artifacts',
    parentField: 'artifact',
  })
  const store = new FileStore(join(setup.dataDir, 'artifact-files'))
  await store.scan()

  const linkOf = (slug: string) => pageLink(slug, pagesUrl())
  const link: { cloud: ArtifactCloud | null; revision: number | null } = {
    cloud: null,
    revision: null,
  }
  let telling: ReturnType<typeof setTimeout> | null = null
  const tell = () => {
    telling ??= setTimeout(() => {
      telling = null
      const now = state()
      broadcast('artifacts:changed', now)
      setup.onFresh(new Set(now.items.filter((card) => card.fresh).map((card) => card.id)))
    }, TELL_MS)
  }
  const sync = new CloudFileSync({
    shelf: fileShelfOf(book),
    store,
    onChange: tell,
    keepMs: 0,
    pool: 'artifacts',
    label: 'artifacts',
  })
  const contents = new ArtifactContents(book, store, sync)
  const owners = new ArtifactOwners({
    book,
    places: setup.places,
    projects: () => setup.workspace.getState(),
  })
  const projectsChanged = () => {
    owners
      .refresh()
      .then((isChanged) => isChanged && tell())
      .catch((error: unknown) => console.warn('[artifacts] проекты не узнались:', error))
  }
  const service = new ArtifactService({
    book,
    contents,
    facts: {
      problem: (id) => sync.facts().problem(id),
      linkOf,
      projectsOf: (row) => owners.openPathsOf(row),
    },
    ownerOf: (project) => owners.ownerOf(project),
    ownerName: () => setup.authorName() || systemName,
    purge: () => {
      sync.purge().catch((error: unknown) => console.warn('[artifacts] файлы не убрались:', error))
    },
    onChange: tell,
  })
  const site = await ArtifactSiteDesk.load({
    service,
    contents,
    file: new JsonFile<StoredSite>(join(setup.dataDir, 'artifact-pages.json'), { mode: 0o600 }),
    pages: () => link.cloud?.pages() ?? null,
    account: () => book.account,
    hasEmail: () => link.cloud?.hasEmail() ?? false,
    onChange: tell,
    onGuestWords: (words) => {
      const row = service.row(words.id)
      setup.onGuestWords(words, row && owners.knownPathOf(row))
    },
  })

  service.connectSite(site)
  // Счётчик приходит с первым же забором, раньше уведомлений и страниц: он ждёт их здесь.
  const readGuests = () => {
    if (link.cloud === null || link.revision === null) return

    site
      .refresh(link.revision)
      .catch((error: unknown) => console.warn('[artifacts] комментарии гостей не пришли:', error))
  }
  const writer = artifactWriter({
    service,
    ask: setup.ask,
    onChange: tell,
    now: Date.now,
  })
  const state = (): ArtifactsState => ({
    isReady: true,
    items: service.cards(),
    writings: writer.view(),
  })

  book.onChange((change) => {
    if (change === 'local') void sync.kick()
  })
  const fileOf = async (id: string, version: string, src: string) => {
    const found = service.hasVersion(id, version) ? await contents.asset(version, src) : null

    return found && { path: found.path, type: found.asset.type }
  }
  const canvasDoc = async (id: string, version: string) => {
    const doc = service.hasVersion(id, version) ? await contents.read(version) : null

    return doc && isCanvasDoc(doc) ? doc : null
  }
  const pages: PagesHost = {
    root: join(__dirname, '../artifact-page'),
    page: (id, version) => pageDataOf(service, contents, id, version),
    file: fileOf,
    canvas: canvasDoc,
    isWhole: (version, doc) => contents.isWhole(version, Object.values(doc.files)),
  }
  servePages(pages)
  const onShelf = (id: string) => {
    const row = service.row(id)

    return row?.trashedAt === null ? row : null
  }
  const browser = new BrowserPages({ ...pages, versionOf: (id) => onShelf(id)?.version ?? null })
  /**
   * Устаревший компьютер корзину не чистит: страницу, которую на другом давно вернули, он стёр бы
   * навсегда. Без облака возвращать больше некому.
   */
  const isFresh = { value: false }
  const checkTrash = () => {
    if (book.account === null || isFresh.value) service.eraseOverdue()
  }
  const trashTimer = setInterval(checkTrash, TRASH_CHECK_MS)
  trashTimer.unref()
  checkTrash()
  void sync.sweep().catch((error: unknown) => console.warn('[artifacts] папка файлов:', error))
  projectsChanged()

  return {
    service,
    contents,
    canvases: new CanvasDesk(service, new CanvasLab(pages.root)),
    owners,
    writer,
    book,
    state,
    projectsChanged,
    open: async (id, comments) => {
      const row = onShelf(id)
      if (!row) return false
      const projectPath = await owners.pathOf(row)
      if (projectPath) await setup.workspace.openProject(projectPath)
      broadcast('artifacts:reveal', { id, comments, projectPath })

      return true
    },
    openInBrowser: async (id, version) => {
      const row = onShelf(id)
      if (!row) return false
      const earlier = version !== null && version !== row.version ? version : null
      if (earlier === null && row.access === 'public' && row.slug)
        return openExternalWeb(linkOf(row.slug))
      if (earlier !== null && !service.hasVersion(id, earlier)) return false
      const doc = await contents.read(earlier ?? row.version)
      if (!doc || (isCanvasDoc(doc) && !(await pages.isWhole(earlier ?? row.version, doc))))
        return false

      return openExternalWeb(await browser.urlOf(id, earlier))
    },
    cover: async (id, version) => {
      const src = (await canvasDoc(id, version))?.cover
      const file = src && (await fileOf(id, version, src))

      return file
        ? `data:${file.type};base64,${(await readFile(file.path)).toString('base64')}`
        : null
    },
    share: async (id, access, guests) => {
      const shared = await site.share(id, access, guests)

      return shared.ok && shared.link ? { ok: true, link: linkOf(shared.link) } : shared
    },
    connect: (cloud) => {
      link.cloud = cloud
      sync.connect(() => cloud.files())
      site.kick()
      readGuests()
    },
    guestsWrote: (revision) => {
      link.revision = revision
      readGuests()
    },
    synced: (startedAt) => {
      isFresh.value = true
      void service
        .heal()
        // Срок в корзине - после сведения: страница, которую вернули на другом компьютере, уже на полке.
        .then(checkTrash)
        .catch((error: unknown) => console.warn('[artifacts] сведение не удалось:', error))
      site.synced(startedAt)
      // Приехали страницы с другого компьютера: у части из них место ещё не названо.
      projectsChanged()
      // Ветки не прочитались в прошлый раз (сеть моргнула) - ещё раз, счётчик тот же.
      readGuests()
      void sync.kick()
      void sync
        .purge()
        .catch((error: unknown) => console.warn('[artifacts] файлы не убрались:', error))
    },
    stale: () => {
      isFresh.value = false
      site.stale()
    },
    purge: () => sync.purge(),
    gatherFiles: () => sync.gather(),
    shutdown: async () => {
      if (telling) clearTimeout(telling)
      clearInterval(trashTimer)
      await browser.stop()
      writer.stopAll()
      sync.stop()
      await site.stop()
      await book.flush()
    },
  }
}

/** Как автор подписан в комментариях, пока не назвался сам: имя из системы, а не адрес почты аккаунта. */
const systemName = (() => {
  try {
    const { username } = userInfo()

    return username ? username.charAt(0).toUpperCase() + username.slice(1) : 'Author'
  } catch {
    return 'Author'
  }
})()
