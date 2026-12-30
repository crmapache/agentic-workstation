import { readFile } from 'node:fs/promises'

import { isRecord } from '@shared/records'

import { canvasOf } from '@agentic-workstation/artifact-kit/canvas/document'
import { CANVAS_KIND } from '@agentic-workstation/artifact-kit/canvas/plain'
import { checkDocument } from '@agentic-workstation/artifact-kit/schema/check'
import type { Asset } from '@agentic-workstation/artifact-kit/schema/document'

import type { FileStore } from '../cloud/file-store'
import type { CloudFileSync } from '../cloud/file-sync'
import { textOf, numberOf } from '../cloud/record-fields'
import type { StoredDoc } from './artifact-doc'
import type { NewAsset } from './artifact-import'
import type { VersionRow, ArtifactBook, ArtifactRecord } from './artifact-records'
import { versionOf } from './artifact-records'

/** Содержание страницы лежит файлом: у записи облака потолок 96 КиБ, а страница бывает больше. */
const PAGE_NAME = 'page.json'

const assetOf = (record: ArtifactRecord): Asset => {
  const width = numberOf(record, 'width')
  const height = numberOf(record, 'height')

  return {
    name: textOf(record, 'name'),
    type: textOf(record, 'type'),
    size: numberOf(record, 'size') ?? 0,
    ...(width && height && { width, height }),
  }
}

const storedOf = (value: unknown, versionId: string): StoredDoc | null => {
  if (isRecord(value) && value['kind'] === CANVAS_KIND) {
    const canvas = canvasOf(value)
    if (!canvas) console.warn('[artifacts] холст не разобрался:', versionId)

    return canvas
  }
  const checked = checkDocument(value, 'stored')
  if (checked.ok) return checked.doc
  console.warn('[artifacts] страница не разобралась:', versionId, checked.problems[0])

  return null
}

/**
 * Содержание версий на диске и в облаке: сама страница - файл, картинки - файлы. Байты этого
 * компьютера читаются сразу, чужие качаются, когда страницу открывают.
 */
export class ArtifactContents {
  /** Недавние страницы разобранными: фрейм, инструменты и обложка читают одну и ту же подряд. */
  private readonly recent = new Map<string, StoredDoc>()

  constructor(
    private readonly book: ArtifactBook,
    private readonly store: FileStore,
    private readonly sync: Pick<CloudFileSync, 'ensureLocal'>,
  ) {}

  /**
   * Положить страницу и её новые файлы, вернуть поля версии. Прежние картинки артефакта новая версия
   * берёт теми же записями: место они занимают один раз.
   */
  async write(
    artifact: string,
    doc: StoredDoc,
    added: readonly NewAsset[],
    known: Readonly<Record<string, string>>,
  ): Promise<Pick<VersionRow, 'file' | 'assets'>> {
    const assets: Record<string, string> = {}
    const placed: string[] = []
    const put = async (asset: Asset, bytes: Buffer) => {
      const id = await this.put(artifact, asset, bytes)
      placed.push(id)

      return id
    }

    try {
      for (const src of Object.keys(doc.assets ?? {})) {
        const fresh = added.find((one) => one.src === src)
        const id = known[src] ?? (fresh && (await put(fresh.asset, fresh.bytes)))
        if (id) assets[src] = id
      }

      const bytes = Buffer.from(JSON.stringify(doc))
      const page = { name: PAGE_NAME, type: 'application/json', size: bytes.length }

      return { file: await put(page, bytes), assets }
    } catch (error) {
      // Версии не будет, а её первые файлы уже в книге: ничьи, они так и занимали бы место аккаунта.
      this.drop(placed)

      throw error
    }
  }

  /** Версия не встала: её файлы, которых нет у прежних, из книги уходят. */
  forget({ file, assets }: Pick<VersionRow, 'file' | 'assets'>, known: readonly VersionRow[]) {
    const kept = new Set(known.flatMap((version) => Object.values(version.assets)))
    this.drop([file, ...Object.values(assets)].filter((id) => !kept.has(id)))
  }

  private drop(ids: readonly string[]) {
    for (const id of ids) this.book.write(id, { deleted: true }, true)
    this.book.commit()
  }

  /** Страница версии; null - байтов нет здесь и облако их пока не отдало. */
  async read(versionId: string): Promise<StoredDoc | null> {
    const known = this.recent.get(versionId)
    if (known) return known
    const version = versionOf(this.book.get(versionId))
    const path = version && (await this.pathOf(version.file))
    if (!path) return null

    try {
      // Файл мог прийти с другого компьютера, где IDE новее: незнакомый блок - отказ, а не полстраницы.
      const doc = storedOf(JSON.parse(await readFile(path, 'utf8')), versionId)
      if (!doc) return null
      this.recent.set(versionId, doc)
      if (this.recent.size > 12) this.recent.delete(this.recent.keys().next().value ?? versionId)

      return doc
    } catch (error) {
      console.warn('[artifacts] страница не прочиталась:', versionId, error)

      return null
    }
  }

  /** Файл картинки версии на этом компьютере и его тип. */
  async asset(versionId: string, src: string): Promise<{ path: string; asset: Asset } | null> {
    const version = versionOf(this.book.get(versionId))
    const id = version?.assets[src]
    const record = id ? this.book.get(id) : undefined
    const path = id ? await this.pathOf(id) : null
    if (!record || !path) return null

    return { path, asset: assetOf(record) }
  }

  /** Картинки версии с байтами - для копии артефакта: ей нужны свои. null - не все здесь. */
  async assetsOf(versionId: string, doc: StoredDoc): Promise<NewAsset[] | null> {
    const copied: NewAsset[] = []

    for (const [src, asset] of Object.entries(doc.assets ?? {})) {
      const found = await this.asset(versionId, src)
      if (!found) return null
      copied.push({ src, asset, bytes: await readFile(found.path) })
    }

    return copied
  }

  /** Все ли файлы холста здесь: без одного скрипта он открылся бы сломанным. Недостающее докачивается. */
  async isWhole(versionId: string, files: readonly string[]): Promise<boolean> {
    const found = await Promise.all(files.map((src) => this.asset(versionId, src)))

    return found.every(Boolean)
  }

  /** Описания картинок версии - по записям, без чтения самой страницы. */
  assetsIn(version: VersionRow): Record<string, Asset> {
    return Object.fromEntries(
      Object.entries(version.assets).flatMap(([src, id]) => {
        const record = this.book.get(id)

        return record ? [[src, assetOf(record)] as const] : []
      }),
    )
  }

  /** Имена файлов версии: что именно увидят по ссылке. */
  assetNames(versionId: string): string[] {
    const version = versionOf(this.book.get(versionId))

    return version ? Object.values(this.assetsIn(version)).map((asset) => asset.name) : []
  }

  private async pathOf(fileId: string): Promise<string | null> {
    const record = this.book.get(fileId)
    if (!record || !(await this.sync.ensureLocal(fileId))) return null

    return this.store.pathOf(fileId, textOf(record, 'name'))
  }

  /** Байты - на диск, запись - в книгу, молча: пачку заканчивает commit того, кто сохраняет. */
  private async put(artifact: string, asset: Asset, bytes: Buffer): Promise<string> {
    const { name, type } = asset
    const staged = await this.store.stageBytes(name, bytes)

    this.store.take(staged.id)

    return this.book.create(
      'artfile',
      {
        artifact,
        name: staged.name,
        type,
        size: bytes.length,
        ...(asset.width && asset.height && { width: asset.width, height: asset.height }),
        deleted: false,
      },
      { id: staged.id, silent: true },
    )
  }
}
