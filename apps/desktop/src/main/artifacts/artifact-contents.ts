import { readFile } from 'node:fs/promises'

import { checkDocument } from '@agentic-workstation/artifact-kit/schema/check'
import type { Asset, ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'

import type { FileStore } from '../cloud/file-store'
import type { CloudFileSync } from '../cloud/file-sync'
import { textOf, numberOf } from '../cloud/record-fields'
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

/**
 * Содержание версий на диске и в облаке: сама страница - файл, картинки - файлы. Байты этого
 * компьютера читаются сразу, чужие качаются, когда страницу открывают.
 */
export class ArtifactContents {
  /** Недавние страницы разобранными: фрейм, инструменты и обложка читают одну и ту же подряд. */
  private readonly recent = new Map<string, ArtifactDoc>()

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
    doc: ArtifactDoc,
    added: readonly NewAsset[],
    known: Readonly<Record<string, string>>,
  ): Promise<Pick<VersionRow, 'file' | 'assets'>> {
    const assets: Record<string, string> = {}

    for (const src of Object.keys(doc.assets ?? {})) {
      const fresh = added.find((one) => one.src === src)
      const id = known[src] ?? (fresh && (await this.put(artifact, fresh.asset, fresh.bytes)))
      if (id) assets[src] = id
    }

    const bytes = Buffer.from(JSON.stringify(doc))
    const file = await this.put(
      artifact,
      { name: PAGE_NAME, type: 'application/json', size: bytes.length },
      bytes,
    )

    return { file, assets }
  }

  /** Страница версии; null - байтов нет здесь и облако их пока не отдало. */
  async read(versionId: string): Promise<ArtifactDoc | null> {
    const known = this.recent.get(versionId)
    if (known) return known
    const version = versionOf(this.book.get(versionId))
    const path = version && (await this.pathOf(version.file))
    if (!path) return null

    try {
      // Файл мог прийти с другого компьютера, где IDE новее: незнакомый блок - отказ, а не полстраницы.
      const checked = checkDocument(JSON.parse(await readFile(path, 'utf8')), 'stored')
      if (!checked.ok) {
        console.warn('[artifacts] страница не разобралась:', versionId, checked.problems[0])

        return null
      }
      this.recent.set(versionId, checked.doc)
      if (this.recent.size > 12) this.recent.delete(this.recent.keys().next().value ?? versionId)

      return checked.doc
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
  async assetsOf(versionId: string, doc: ArtifactDoc): Promise<NewAsset[] | null> {
    const copied: NewAsset[] = []

    for (const [src, asset] of Object.entries(doc.assets ?? {})) {
      const found = await this.asset(versionId, src)
      if (!found) return null
      copied.push({ src, asset, bytes: await readFile(found.path) })
    }

    return copied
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
