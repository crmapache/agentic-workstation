import { canvasOf } from '@agentic-workstation/artifact-kit/canvas/document'
import {
  CANVAS_KIND,
  isCanvasDoc,
  CANVAS_ENTRY,
} from '@agentic-workstation/artifact-kit/canvas/plain'
import type { CanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'

import { BadFiles } from './artifact-import'
import type { NewAsset } from './artifact-import'
import type { SaveOutcome, SaveRequest, ArtifactService } from './artifact-service'
import { assetFrom, readCanvas, readSource, assetOfFile } from './canvas-folder'
import type { FolderFile } from './canvas-folder'
import type { CanvasLab } from './canvas-lab'
import { htmlOf } from './canvas-pages'
import { packSource } from './canvas-source'
import { CANVAS_WIDTHS } from './canvas-visit'
import type { LabAsk, LabReport } from './canvas-visit'

export type CanvasRequest = Omit<SaveRequest, 'page' | 'palette'> & {
  /** Название; null - прежнее, а у нового холста - из <title> страницы. */
  title: string | null
  folder: string
  source: string | null
  /** Версия, которую агент правил: в другом чате могли сохранить свою. */
  base: string | null
}

export type CanvasCheck = Pick<LabAsk, 'shots' | 'hash' | 'clicks' | 'hover' | 'from'> & {
  folder: string
}

export type CanvasOutcome = SaveOutcome & {
  report?: LabReport
  /** Файлы те же, что у показанной версии: новой не завели. */
  isSame?: boolean
  /** У прежней версии были исходники, а с этой их не дали: дальше править пришлось бы сборку. */
  lostSource?: boolean
}

const TITLE_MAX = 140
const TITLE_WITHIN = 16 * 1024

const titleIn = (files: readonly FolderFile[]): string => {
  const entry = files.find(({ path }) => path === CANVAS_ENTRY)
  // Название стоит в начале; искать его по мегабайтам разметки - держать главный процесс.
  const html = entry ? htmlOf(entry.bytes.subarray(0, TITLE_WITHIN)) : ''
  const title = /<title>([^<]{0,1000})<\/title>/i.exec(html)?.[1] ?? ''

  return title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)
}

/** Одно и то же содержание: агент сохранил ещё раз, ничего не поменяв. Обложку Chromium рисует не байт в байт. */
const isSameCanvas = (one: CanvasDoc, two: CanvasDoc): boolean => {
  const bare = ({ title, files, source }: CanvasDoc) =>
    JSON.stringify([title, Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)), source])

  return bare(one) === bare(two)
}

/**
 * Холсты для агента (ADR 0315): показать черновик и сохранить его. Сохраняются ровно те байты, что открыло
 * невидимое окно: папку между проверкой и записью могли поменять.
 */
export class CanvasDesk {
  constructor(
    private readonly service: ArtifactService,
    private readonly lab: Pick<CanvasLab, 'check'>,
  ) {}

  /** Черновик на глаза агенту: версий и карточек не оставляет. */
  async check({ folder, ...ask }: CanvasCheck): Promise<LabReport> {
    return this.lab.check({
      ...ask,
      files: await readCanvas(folder),
      measures: Object.values(CANVAS_WIDTHS),
      withCover: false,
    })
  }

  async save(request: CanvasRequest): Promise<CanvasOutcome> {
    try {
      const refusal = this.refusalOf(request)
      if (refusal) return { ok: false, problems: [refusal] }
      const files = await readCanvas(request.folder)
      const source = request.source && (await readSource(request.source, request.folder))
      const title = this.titleOf(request, files)
      if (!title) return { ok: false, problems: ['give the canvas a title'] }
      const report = await this.lab.check({
        files,
        shots: [],
        measures: Object.values(CANVAS_WIDTHS),
        hash: '',
        clicks: [],
        hover: null,
        from: 0,
        withCover: true,
      })
      if (report.problems.length > 0) return { ok: false, problems: report.problems, report }
      const { doc, added } = docOf(title, files, source ? await packSource(source) : null, report)
      const last = await this.lastOf(request.id)
      if (last && isSameCanvas(last.doc, doc))
        return { ok: true, id: last.id, version: last.version, report, isSame: true }
      if (!canvasOf(doc)) return { ok: false, problems: ['the canvas does not hold together'] }
      // Проверка и запись файлов идут секунды: другой чат мог сохранить своё или человек - убрать холст.
      const saved = await this.service.saveCanvas(doc, added, request, () =>
        this.refusalOf(request),
      )
      if (!saved.ok) return saved

      return { ...saved, report, ...(last?.doc.source && !doc.source && { lostSource: true }) }
    } catch (error) {
      if (error instanceof BadFiles) return { ok: false, problems: error.problems }

      throw error
    }
  }

  private refusalOf({ id, base }: CanvasRequest): string | null {
    if (id === null) return null
    const row = this.service.row(id)
    if (!row || row.trashedAt !== null) return `there is no artifact ${id}`
    if (row.kind !== CANVAS_KIND)
      return 'this artifact is a page of blocks, not a canvas: change it with artifact_save, or save the canvas as a new one'
    if (base === null)
      return 'give "base": the version you changed, from artifact_read or from your last canvas_save'
    if (base !== row.version)
      return `the canvas has changed since you read it: another chat saved a version or the user restored one. Read it again with artifact_read, put your change into those files and save with base ${row.version}`

    return null
  }

  private titleOf({ id, title }: CanvasRequest, files: readonly FolderFile[]): string {
    const given = title?.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)

    return given || (id && this.service.row(id)?.title) || titleIn(files)
  }

  /** Показанная версия холста; null - холст новый или её байтов здесь нет. */
  private async lastOf(id: string | null) {
    const row = id === null ? null : this.service.row(id)
    const doc = row && (await this.service.page(row.id))

    return row && doc && isCanvasDoc(doc) ? { id: row.id, version: row.version, doc } : null
  }
}

const docOf = (
  title: string,
  files: readonly FolderFile[],
  source: NewAsset | null,
  { cover }: LabReport,
): { doc: CanvasDoc; added: NewAsset[] } => {
  const placed = files.map((file) => ({ path: file.path, asset: assetOfFile(file) }))
  const picture = cover && assetFrom('cover.jpg', 'image/jpeg', cover)
  const added = [
    ...placed.map(({ asset }) => asset),
    ...(source ? [source] : []),
    ...(picture ? [picture] : []),
  ]

  return {
    doc: {
      kind: CANVAS_KIND,
      title,
      files: Object.fromEntries(placed.map(({ path, asset }) => [path, asset.src])),
      ...(source && { source: source.src }),
      ...(picture && { cover: picture.src }),
      assets: Object.fromEntries(added.map(({ src, asset }) => [src, asset])),
    },
    added,
  }
}
