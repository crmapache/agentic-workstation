import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { CANVAS_KIND, isCanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'
import { OWNER } from '@agentic-workstation/artifact-kit/comments/thread'
import type { ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import { filesOf } from '@agentic-workstation/artifact-kit/schema/files'

import type { ReadArtifact, ArtifactsPort } from '../workstation/workstation-link'
import type { ArtifactConfirm } from './artifact-confirm'
import type { ArtifactsRuntime } from './artifact-setup'
import { AI_NAMES } from './artifact-threads'
import { readCanvasBack } from './canvas-back'

/** Куда кладётся страница для правки: папка IDE, а не проект - в git человека она не попадёт. */
const WORK_DIR = 'artifact-work'

/** Страница глазами агента: без того, что добавляет сама IDE (описания файлов, контуры карт). */
const editable = ({ assets: _assets, maps: _maps, ...page }: ArtifactDoc) => page

/**
 * Артефакты для инструментов агентов (ADR 0278) - той же службой, что у окна. Наружу (ссылка всем,
 * ответ гостю) уходит только подтверждённое человеком.
 */
export const artifactsPort = (
  runtime: ArtifactsRuntime,
  confirm: ArtifactConfirm,
  dataDir: string,
): ArtifactsPort => {
  const { service, contents, owners, canvases } = runtime
  const card = (id: string) => runtime.state().items.find((one) => one.id === id) ?? null

  const read = async (id: string, asked: string | null): Promise<ReadArtifact | null> => {
    const row = service.row(id)
    const version = asked ?? row?.version ?? ''
    const page = row && service.hasVersion(id, version) ? await contents.read(version) : null
    if (!row || !page) return null
    const dir = join(dataDir, WORK_DIR)
    if (isCanvasDoc(page)) return readCanvasBack(contents, { id, version, doc: page, dir })
    // Прежняя версия - своим файлом: правку показанной она не затирает.
    const file = join(
      dir,
      version === row.version ? `${id}.json` : `${id}-${version.slice(0, 8)}.json`,
    )
    await mkdir(dir, { recursive: true })
    await writeFile(file, JSON.stringify(editable(page), null, 2), { mode: 0o600 })
    const sources = [...new Set(filesOf(page.blocks).map(({ src }) => src))]
    const pictures = await Promise.all(
      sources.map(async (src) => {
        const found = await contents.asset(version, src)

        return found && { src, name: found.asset.name, path: found.path }
      }),
    )

    return { kind: 'page', version, file, pictures: pictures.filter((one) => one !== null) }
  }

  return {
    has: (id) => service.row(id) !== null,
    isTrashed: (id) => service.row(id)?.trashedAt != null,
    projectOf: (id) => {
      const row = service.row(id)

      return row && owners.knownPathOf(row)
    },
    card,
    list: async (path) => {
      const own = path === null ? null : await owners.ofProject(path)

      return runtime
        .state()
        .items.filter((item) => item.trashedAt === null && (own === null || own.has(item.id)))
    },
    save: (request) => service.save(request),
    checkCanvas: (request) => canvases.check(request),
    saveCanvas: (request) => canvases.save(request),
    versions: (id) => service.versions(id),
    read,
    threads: (id) => service.threads(id),
    reply: async (id, threadId, text, resolve, ai) => {
      const thread = service.threads(id).find((one) => one.id === threadId)
      const asUser = ai === null
      const isPublic = !thread?.mine
      // Свой ответ ИИ в заметке автора наружу не уходит: его подтверждать нечего. А слова от имени
      // человека - всегда: другой агент прочтёт их как его просьбу.
      if (text && (isPublic || asUser)) {
        const title = service.row(id)?.title ?? ''
        const by = asUser ? service.ownerName() : AI_NAMES[ai]
        if (!(await confirm.reply({ title, text, by, asUser, isPublic }))) return false
      }
      if (text) {
        const message = { id: randomUUID(), uid: OWNER, by: '', time: Date.now(), text }
        await service.act(id, { act: 'reply', threadId, message }, ai)
      }
      if (resolve) await service.act(id, { act: 'resolve', threadId, resolved: true })

      return true
    },
    share: async (id, access) => {
      const row = service.row(id)
      if (!row) return { ok: false, code: 'coming' }
      if (row.kind === CANVAS_KIND && access === 'public') return { ok: false, code: 'canvas' }
      if (access === 'public' && row.access !== 'public') {
        // «Да» сказано той версии, о которой спросили: пока окно висело, агент мог её сменить.
        for (let asked = ''; asked !== service.row(id)?.version;) {
          const now = service.row(id)
          if (!now) return { ok: false, code: 'coming' }
          asked = now.version
          if (!(await confirm.share(now.title, contents.assetNames(asked))))
            return { ok: false, code: 'cancelled' }
        }
      }

      return runtime.share(id, access, row.guests)
    },
  }
}
