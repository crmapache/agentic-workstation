import type { ArtifactCard, ArtifactVersion } from '@shared/artifacts'

import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'
import type { CommentAct } from '@agentic-workstation/artifact-kit/page/messages'
import { checkDocument } from '@agentic-workstation/artifact-kit/schema/check'
import { coverOf } from '@agentic-workstation/artifact-kit/schema/cover'
import type { ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import { plainText } from '@agentic-workstation/artifact-kit/schema/plain'

import { textOf, isAlive } from '../cloud/record-fields'
import type { ArtifactContents } from './artifact-contents'
import { faceless, healArtifacts } from './artifact-heal'
import { BadFiles, importFiles } from './artifact-import'
import { withMaps } from './artifact-maps'
import { paletteOf, versionOf, artifactOf } from './artifact-records'
import type { VersionRow, ArtifactRow, ArtifactBook } from './artifact-records'
import { forgetOld } from './artifact-retention'
import { cardOf, notesOf, versionsOf, artifactsIn } from './artifact-shelf'
import type { ShelfFacts } from './artifact-shelf'
import { ownMessage, threadIdOf, ArtifactNotes } from './artifact-threads'

/** Что сохраняют: страницу целиком - новой или следующей версией прежней. */
export type SaveRequest = {
  id: string | null
  page: unknown
  note: string
  author: VersionRow['author']
  /** Цвет новой страницы или новый цвет прежней; null - не менять. */
  palette: string | null
  project: { name: string; path: string } | null
}

export type SaveOutcome =
  { ok: true; id: string; version: string } | { ok: false; problems: string[] }

/**
 * Публичная сторона артефактов (artifact-site.ts): копия страницы на сервере и ветки гостей. Служба
 * только говорит ей, что поменялось, - сеть и повторы у неё свои.
 */
export type ArtifactSite = {
  /** Страница, цвет или доступ к комментариям поменялись: обновить копию. */
  changed: (id: string) => void
  removed: (row: ArtifactRow) => void
  threads: (id: string) => readonly Thread[]
  act: (id: string, act: CommentAct) => Promise<void>
}

export type ArtifactServiceSetup = {
  book: ArtifactBook
  contents: ArtifactContents
  facts: Pick<ShelfFacts, 'problem' | 'linkOf'>
  /** Имя автора в комментариях: первое слово имени из системы. */
  ownerName: () => string
  /** Удалённые файлы - из облака и с диска. */
  purge: () => void
  onChange: () => void
  now?: () => number
}

/**
 * Артефакты IDE (ADR 0278): сохранить страницу, показать полку, вернуть версию, перекрасить,
 * удалить, вести комментарии. Окно, инструменты агентов и фоновая запись ходят сюда одними и теми же
 * методами.
 */
export class ArtifactService {
  private readonly notes: ArtifactNotes
  private site: ArtifactSite | null = null

  constructor(private readonly setup: ArtifactServiceSetup) {
    this.notes = new ArtifactNotes(setup.book)
    setup.book.onChange(() => setup.onChange())
  }

  connectSite(site: ArtifactSite) {
    this.site = site
  }

  cards(): ArtifactCard[] {
    const facts: ShelfFacts = {
      ...this.setup.facts,
      guestThreads: (id) => this.site?.threads(id) ?? [],
    }

    return artifactsIn(this.setup.book).map((row) => cardOf(this.setup.book, row, facts))
  }

  row(id: string): ArtifactRow | null {
    return artifactOf(this.setup.book.get(id))
  }

  rows(): ArtifactRow[] {
    return artifactsIn(this.setup.book)
  }

  /** Человек отпустил правку агента: по ссылке - то же, что здесь. */
  updateLink(id: string) {
    const row = this.row(id)
    if (row?.access !== 'public') return
    this.setup.book.write(id, { publicVersion: row.version })
    this.site?.changed(id)
  }

  /** Страница показанной версии; null - её байтов пока нет на этом компьютере. */
  page(id: string): Promise<ArtifactDoc | null> {
    return this.setup.contents.read(this.row(id)?.version ?? '')
  }

  /**
   * Сохранить страницу. Проверка - до любых записей: отказ агент чинит и присылает снова, а полка о
   * неудачной попытке не знает.
   */
  async save(request: SaveRequest): Promise<SaveOutcome> {
    const checked = checkDocument(strip(request.page), 'draft')
    if (!checked.ok) return { ok: false, problems: checked.problems }
    const row = request.id === null ? null : this.row(request.id)
    if (request.id !== null && !row)
      return { ok: false, problems: [`there is no artifact ${request.id}`] }

    const versions = row ? versionsOf(this.setup.book, row.id).toReversed() : []

    try {
      const { doc, added } = await importFiles(
        checked.doc,
        merged(versions.map((version) => this.setup.contents.assetsIn(version))),
      )
      const ready = await withMaps(doc)
      const id = row?.id ?? crypto.randomUUID()
      const { file, assets } = await this.setup.contents.write(
        id,
        ready,
        added,
        merged(versions.map((version) => version.assets)),
      )

      return this.keep(id, ready, { file, assets }, request)
    } catch (error) {
      if (error instanceof BadFiles) return { ok: false, problems: error.problems }

      throw error
    }
  }

  versions(id: string): ArtifactVersion[] {
    const shown = this.row(id)?.version

    return versionsOf(this.setup.book, id).map((version) => ({
      id: version.id,
      at: version.at,
      note: version.note,
      isShown: version.id === shown,
    }))
  }

  /** Вернуть прежнюю версию: страница снова та, комментарии остаются. false - байтов её здесь нет. */
  async restore(id: string, versionId: string): Promise<boolean> {
    const version = versionOf(this.setup.book.get(versionId))
    const doc = version?.artifact === id ? await this.setup.contents.read(versionId) : null
    if (!doc) return false
    // Версию вернул человек: она сразу и у гостей.
    this.setup.book.write(id, {
      ...headOf(doc),
      version: versionId,
      publicVersion: versionId,
      changedAt: this.time(),
    })
    this.site?.changed(id)

    return true
  }

  /** После сверки с облаком: правки, сделанные порознь, сходятся (artifact-heal.ts). */
  async heal() {
    healArtifacts(this.setup.book)
    for (const { artifact, version } of faceless(this.setup.book)) {
      // Байты есть не везде: лицо вернёт тот компьютер, где версию сохранили.
      const doc = await this.setup.contents.read(version)
      if (doc && this.row(artifact)) this.setup.book.write(artifact, { ...headOf(doc), version })
    }
  }

  setPalette(id: string, palette: string) {
    if (this.row(id) && this.setup.book.write(id, { palette: paletteOf(palette) }))
      this.site?.changed(id)
  }

  /** Копия страницы: приватная, со своими комментариями с нуля. */
  async duplicate(id: string, title: (title: string) => string): Promise<string | null> {
    const row = this.row(id)
    const doc = row && (await this.page(id))
    const version = row && versionOf(this.setup.book.get(row.version))
    if (!row || !doc || !version) return null
    const added = await Promise.all(
      Object.entries(doc.assets ?? {}).map(async ([src, asset]) => {
        const bytes = await this.setup.contents.bytes(row.version, src)

        return bytes ? { src, asset, bytes } : null
      }),
    )
    if (added.includes(null)) return null
    const copy = crypto.randomUUID()
    const page = { ...doc, title: title(row.title) }
    const { file, assets } = await this.setup.contents.write(
      copy,
      page,
      added.filter((one) => one !== null),
      {},
    )
    const saved = this.keep(
      copy,
      page,
      { file, assets },
      {
        note: '',
        author: 'user',
        palette: row.palette,
        project: row.project ? { name: row.project, path: row.projectPath ?? '' } : null,
      },
    )

    return saved.id
  }

  /** Удалить со всеми версиями: место освобождается сразу, публичная ссылка перестаёт открываться. */
  remove(ids: readonly string[]) {
    const { book } = this.setup

    for (const id of ids) {
      const row = this.row(id)
      if (!row) continue
      if (row.slug) this.site?.removed(row)
      for (const record of book.records()) {
        const isOwn = record.kind !== 'artifact' && textOf(record, 'artifact') === id
        if (isOwn && isAlive(record)) book.write(record.id, { deleted: true }, true)
      }
      book.write(id, { deleted: true, cover: null, title: '' }, true)
    }

    book.commit()
    this.setup.purge()
  }

  // --- комментарии --------------------------------------------------------------------------

  threads(id: string): Thread[] {
    return [...notesOf(this.setup.book, id), ...(this.site?.threads(id) ?? [])]
  }

  ownerName(): string {
    return this.setup.ownerName()
  }

  /**
   * Действие автора над комментарием. Новая ветка на публичной странице видна всем, на приватной
   * остаётся заметкой; дальше ветка живёт там, где её завели.
   */
  async act(id: string, act: CommentAct): Promise<void> {
    const row = this.row(id)
    if (!row) throw new Error('Такого артефакта нет')
    const own = this.signed(act)
    const isNote = act.act === 'add' ? row.access !== 'public' : this.notes.has(threadIdOf(act))
    if (isNote) this.notes.act(id, own)
    else if (this.site) await this.site.act(id, own)
    else throw new Error('Публичная сторона артефактов ещё не поднялась')
  }

  /** Страницу закрывают: ветки гостей остаются у автора заметками. */
  keepThreads(id: string, threads: readonly Thread[]) {
    this.notes.keep(id, threads)
  }

  /** Автор открыл комментарии: чужие слова прочитаны. */
  seen(id: string) {
    const row = this.row(id)
    const last = Math.max(
      0,
      ...(this.site?.threads(id) ?? []).flatMap((one) => one.messages.map((m) => m.time)),
    )
    if (row && last > row.seenAt) this.setup.book.write(id, { seenAt: Math.max(last, this.time()) })
  }

  /** Поля публичной стороны: адрес, доступ, можно ли гостям писать. */
  setAccess(
    id: string,
    fields: {
      access?: 'private' | 'public'
      slug?: string
      guests?: boolean
      publicVersion?: string
    },
  ) {
    this.setup.book.write(id, fields)
  }

  // --- внутреннее ---------------------------------------------------------------------------

  private keep(
    id: string,
    doc: ArtifactDoc,
    content: Pick<VersionRow, 'file' | 'assets'>,
    request: Pick<SaveRequest, 'note' | 'author' | 'palette' | 'project'>,
  ): { ok: true; id: string; version: string } {
    const { book } = this.setup
    const now = this.time()
    const version = book.create(
      'artver',
      {
        artifact: id,
        at: now,
        note: request.note.slice(0, 300),
        author: request.author,
        deleted: false,
        ...content,
      },
      { silent: true },
    )
    const fields = { ...headOf(doc), version, changedAt: now }

    const before = this.row(id)
    if (before) {
      // У открытой страницы гости остаются на прежней версии, пока человек не отпустит новую: правку
      // агенту мог подсказать чужой комментарий, а с ней уехал бы и местный файл.
      const publicVersion = before.access === 'public' ? before.publicVersion : ''
      book.write(
        id,
        {
          ...fields,
          publicVersion,
          ...(request.palette !== null && { palette: paletteOf(request.palette) }),
        },
        true,
      )
      forgetOld(book, id)
    } else {
      book.create(
        'artifact',
        {
          ...fields,
          palette: paletteOf(request.palette),
          project: request.project?.name ?? '',
          projectPath: request.project?.path ?? '',
          access: 'private',
          guests: true,
          createdAt: now,
          seenAt: now,
          deleted: false,
        },
        { id, silent: true },
      )
    }
    book.commit()
    this.setup.purge()

    return { ok: true, id, version }
  }

  private signed(act: CommentAct): CommentAct {
    const sign = (message: Parameters<typeof ownMessage>[0]) =>
      ownMessage(message, this.setup.ownerName(), this.time())
    if (act.act === 'add')
      return { ...act, thread: { ...act.thread, message: sign(act.thread.message) } }

    return act.act === 'reply' ? { ...act, message: sign(act.message) } : act
  }

  private time() {
    return (this.setup.now ?? Date.now)()
  }
}

/** Агент правит прочитанную страницу: то, что добавила IDE, он не пишет, а если вернул - не беда. */
const strip = (page: unknown): unknown => {
  if (typeof page !== 'object' || page === null || Array.isArray(page)) return page
  const { assets: _assets, maps: _maps, ...rest } = page as Record<string, unknown>

  return rest
}

/**
 * Одно на все живые версии: агент мог прочитать страницу до отката и прислать картинку оттуда. Новая
 * версия важнее прежней.
 */
const merged = <Value>(maps: readonly Record<string, Value>[]): Record<string, Value> =>
  Object.fromEntries(maps.flatMap((map) => Object.entries(map)))

/** Поля артефакта, которые берутся из самой страницы. */
const headOf = (doc: ArtifactDoc) => ({
  title: plainText(doc.title),
  kind: doc.kind ?? 'report',
  cover: coverOf(doc),
})
