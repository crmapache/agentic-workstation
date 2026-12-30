import { rm, stat, mkdir, readdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'

import { DAY_MS } from '@shared/time-units'

import type { CanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'

import type { ReadArtifact } from '../workstation/workstation-link'
import type { ArtifactContents } from './artifact-contents'
import { unpackSource } from './canvas-source'

/** Сколько папка прочитанного холста лежит без дела: агент мог взяться за правку и на другой день. */
const KEEP_MS = 7 * DAY_MS
const PREFIX = 'canvas-'

/** Когда в папке последний раз что-то меняли: сама папка о правке файла внутри не знает. */
const touchedAt = async (path: string): Promise<number> => {
  const names = await readdir(path, { recursive: true }).catch(() => [])
  const times = await Promise.all(
    ['', ...names].map((name) =>
      stat(join(path, name)).then(
        ({ mtimeMs }) => mtimeMs,
        () => 0,
      ),
    ),
  )

  return times.reduce((last, time) => Math.max(last, time), 0)
}

/** Убрать папки, до которых давно никто не дотрагивался. */
export const sweepWork = async (dir: string, now = Date.now()) => {
  for (const name of await readdir(dir).catch(() => [])) {
    if (!name.startsWith(PREFIX)) continue
    const path = join(dir, name)
    if (now - (await touchedAt(path)) > KEEP_MS)
      await rm(path, { recursive: true, force: true }).catch(() => undefined)
  }
}

/**
 * Холст обратно папкой: страница и, если её собирали, исходники. Папка у каждого чтения своя: два чата, которые
 * правят один холст, друг друга не затирают. null - байтов здесь ещё нет.
 */
export const readCanvasBack = async (
  contents: ArtifactContents,
  { id, version, doc, dir }: { id: string; version: string; doc: CanvasDoc; dir: string },
): Promise<ReadArtifact | null> => {
  await sweepWork(dir)
  const root = join(dir, `${PREFIX}${id.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}`)
  const folder = join(root, 'page')

  for (const [path, src] of Object.entries(doc.files)) {
    const found = await contents.asset(version, src)
    if (!found) return null
    const target = join(folder, path)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(found.path, target)
  }
  const packed = doc.source && (await contents.asset(version, doc.source))
  if (doc.source && !packed) return null
  if (!packed) return { kind: 'canvas', version, folder, source: null }
  const source = join(root, 'source')

  for (const { path, bytes } of await unpackSource(await readFile(packed.path))) {
    const target = join(source, path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, bytes)
  }

  return { kind: 'canvas', version, folder, source }
}
