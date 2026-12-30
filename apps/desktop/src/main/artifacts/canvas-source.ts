import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'

import { isRecord } from '@shared/records'

import { isSourcePath, CANVAS_LIMITS } from '@agentic-workstation/artifact-kit/canvas/plain'

import type { NewAsset } from './artifact-import'
import { assetFrom } from './canvas-folder'
import type { FolderFile } from './canvas-folder'

/**
 * Исходники холста одним файлом (ADR 0315): десятки мелких файлов - это десятки записей облака на каждую
 * версию. Внутри - сжатый JSON «путь: base64», а не архив: распаковка чужого архива по путям из него - лишний риск.
 */
const SOURCE_NAME = 'source.json.gz'
const SOURCE_TYPE = 'application/gzip'

export const packSource = async (files: readonly FolderFile[]): Promise<NewAsset> => {
  const json = JSON.stringify(
    Object.fromEntries(files.map(({ path, bytes }) => [path, bytes.toString('base64')])),
  )

  return assetFrom(SOURCE_NAME, SOURCE_TYPE, await promisify(gzip)(json))
}

/** Исходники обратно файлами; архив пришёл с другого компьютера, поэтому пути проверяются заново. */
export const unpackSource = async (bytes: Buffer): Promise<FolderFile[]> => {
  const json = await promisify(gunzip)(bytes, {
    // base64 длиннее файла на треть, с запасом на имена.
    maxOutputLength: CANVAS_LIMITS.sourceBytes * 2,
  })
  const packed: unknown = JSON.parse(json.toString('utf8'))
  if (!isRecord(packed)) return []

  return Object.entries(packed).flatMap(([path, value]) =>
    typeof value === 'string' && isSourcePath(path)
      ? [{ path, bytes: Buffer.from(value, 'base64') }]
      : [],
  )
}
