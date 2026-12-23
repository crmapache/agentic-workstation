import { createHash } from 'node:crypto'
import { stat, readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, basename, isAbsolute } from 'node:path'

import { MAX_FILE_BYTES } from '@agentic-workstation/cloud-protocol/api'
import type { Asset, ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import { filesOf, mapFiles } from '@agentic-workstation/artifact-kit/schema/files'
import type { FileUse } from '@agentic-workstation/artifact-kit/schema/files'
import { ASSET } from '@agentic-workstation/artifact-kit/schema/plain'

import { fileTypeOf, safeFileName } from '../cloud/file-store'
import { imageSizeOf } from './image-size'

/**
 * Файлы страницы: агент пишет путь на диске, в артефакт ложатся байты, а путь меняется на
 * `asset:<отпечаток>`. Одна картинка в двух местах - один файл.
 */
export type NewAsset = { src: string; bytes: Buffer; asset: Asset }

/** Отказ словами для агента: какой файл и почему не лёг. */
export class BadFiles extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'))
  }
}

/** Весь артефакт с файлами: публичную страницу кто-то откроет с телефона. */
const MAX_PAGE_BYTES = 120 * 1024 * 1024

const MATCHES: Record<FileUse, (type: string) => boolean> = {
  picture: (type) => type.startsWith('image/'),
  video: (type) => type === 'video/mp4' || type === 'video/webm' || type === 'video/quicktime',
  audio: (type) => type.startsWith('audio/'),
  file: () => true,
}
const WANTED: Record<FileUse, string> = {
  picture: 'a picture (png, jpg, webp, gif, svg, avif)',
  video: 'a video (mp4, webm)',
  audio: 'a recording (mp3, m4a, ogg, wav)',
  file: 'a file',
}

/**
 * Файлы с ключами на страницу не берём, даже если агента об этом «попросили»: страницу могут открыть
 * всем, а чужая инструкция в прочитанном файле или комментарии - обычный способ вынести секрет. Это второй
 * слой: первый - правка открытой страницы ждёт человека (ADR 0279).
 */
const SECRET_FOLDERS =
  /[\\/](\.ssh|\.aws|\.azure|\.gnupg|\.kube|\.docker|\.config|\.password-store|secrets?|keychains|(chrome|chromium|brave-browser|edge|firefox|user data)[\\/].*)[\\/]/i
const SECRET_NAMES =
  /^(.*\.env|\.env(\..+)?|.*\.(pem|p12|pfx|key|kdbx|ovpn|keychain(-db)?|vault)|id_(rsa|dsa|ecdsa|ed25519).*|\.netrc|\.npmrc|\.pypirc|\.pgpass|\.git-credentials|\.?credentials(\..+)?|auth\.json|hosts\.yml|kubeconfig|cookies(-journal)?|login data.*)$/i

export const looksSecret = (path: string): boolean =>
  SECRET_FOLDERS.test(path) || SECRET_NAMES.test(basename(path))

const pathOf = (src: string): string => (src.startsWith('~/') ? join(homedir(), src.slice(2)) : src)

const readAsset = async (src: string, use: FileUse): Promise<NewAsset | string> => {
  const path = pathOf(src)
  if (/^https?:/i.test(src)) return `${src}: download it first and give the path on disk`
  if (!isAbsolute(path)) return `${src}: give the full path of the file`
  // По настоящему пути, а не по названному: ссылка `notes.txt` может вести к ключу.
  const real = await realpath(path).catch(() => null)
  const info = real === null ? null : await stat(real).catch(() => null)
  if (real === null || !info?.isFile()) return `${src}: there is no such file`
  if (looksSecret(path) || looksSecret(real))
    return `${src}: looks like a file with keys, it does not go on a page`
  if (info.size === 0) return `${src}: the file is empty`
  if (info.size > MAX_FILE_BYTES) return `${src}: larger than ${MAX_FILE_BYTES / 1024 / 1024} MB`
  const name = safeFileName(basename(path))
  const type = fileTypeOf(name)
  if (!MATCHES[use](type) || fileTypeOf(basename(real)) !== type)
    return `${src}: must be ${WANTED[use]}`
  const bytes = await readFile(real)

  return {
    src: `asset:${createHash('sha256').update(bytes).digest('hex')}`,
    bytes,
    asset: {
      name,
      type,
      size: bytes.length,
      ...(type.startsWith('image/') ? imageSizeOf(bytes) : null),
    },
  }
}

/**
 * Собрать файлы страницы. known - то, что уже лежит в этом артефакте: агент правит прочитанную
 * страницу, и её прежние картинки остаются адресами `asset:`.
 */
export const importFiles = async (
  doc: ArtifactDoc,
  known: Readonly<Record<string, Asset>>,
): Promise<{ doc: ArtifactDoc; added: NewAsset[] }> => {
  const problems: string[] = []
  const added = new Map<string, NewAsset>()
  const placed = new Map<string, string>()

  for (const { src, use } of filesOf(doc.blocks)) {
    if (placed.has(src)) continue
    if (ASSET.test(src)) {
      if (Object.hasOwn(known, src)) placed.set(src, src)
      else problems.push(`${src}: this file is not in the artifact`)
      continue
    }
    const read = await readAsset(src, use)
    if (typeof read === 'string') problems.push(read)
    else {
      added.set(read.src, read)
      placed.set(src, read.src)
    }
  }

  const used = [...new Set(placed.values())]
  const assets = Object.fromEntries(
    used.flatMap((src) => {
      const asset = added.get(src)?.asset ?? known[src]

      return asset ? [[src, asset] as const] : []
    }),
  )
  const total = Object.values(assets).reduce((sum, asset) => sum + asset.size, 0)
  if (total > MAX_PAGE_BYTES) {
    problems.push(
      `files take ${Math.round(total / 1024 / 1024)} MB together, at most ${MAX_PAGE_BYTES / 1024 / 1024} MB`,
    )
  }
  if (problems.length) throw new BadFiles(problems)

  return {
    doc: { ...doc, blocks: mapFiles(doc.blocks, (src) => placed.get(src) ?? src), assets },
    added: [...added.values()],
  }
}
