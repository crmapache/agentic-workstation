import type { ArtifactAccess, ArtifactAuthor } from '@shared/artifacts'
import { isRecord } from '@shared/records'

import type { Place, Thread, Message } from '@agentic-workstation/artifact-kit/comments/thread'
import type { ArtifactDoc } from '@agentic-workstation/artifact-kit/schema/document'
import { PALETTES } from '@agentic-workstation/artifact-kit/schema/plain'
import type { Palette } from '@agentic-workstation/artifact-kit/schema/plain'

import type { RecordBook } from '../cloud/record-book'
import { refOf, flagOf, textOf, isAlive, valueOf, numberOf } from '../cloud/record-fields'
import type { SyncRecord } from '../cloud/sync-records'
import { HOME_PLACE } from '../workspace/project-places'

/**
 * Записи книги артефактов (ADR 0278). Сам артефакт - название, вид, цвет, доступ и обложка; версия -
 * содержание одного сохранения; файл - байты: содержание версии или картинка на ней; заметка -
 * ветка комментария автора к своей странице. Комментарии гостей живут на сервере рядом с публичной
 * страницей.
 */
export const ARTIFACT_KINDS = ['artifact', 'artver', 'artfile', 'artnote'] as const
export type ArtifactRecordKind = (typeof ARTIFACT_KINDS)[number]
export type ArtifactBook = RecordBook<ArtifactRecordKind>
export type ArtifactRecord = SyncRecord<ArtifactRecordKind>

export type ArtifactRow = {
  id: string
  title: string
  kind: string
  palette: Palette
  /** Имя проекта и его папка на компьютере, где страницу сделали. */
  project: string | null
  projectPath: string | null
  /** Проект одинаково на всех компьютерах (artifact-owners.ts); пусто - ещё не узнан. */
  place: string
  access: ArtifactAccess
  slug: string | null
  guests: boolean
  createdAt: number
  changedAt: number
  seenAt: number
  /** Показанная версия. */
  version: string
  /** Версия, которую видят гости: правка агента уходит к ним только после «да» человека. */
  publicVersion: string
  cover: ArtifactDoc
  /** Когда убрали в корзину; null - на полке. */
  trashedAt: number | null
}

export type VersionRow = {
  id: string
  artifact: string
  at: number
  /** Номер по порядку; 0 - запись до ADR 0315, номер ей считает полка. */
  number: number
  note: string
  author: ArtifactAuthor['provider']
  /** Файл содержания и файлы картинок: `asset:<отпечаток>` - id записи файла. */
  file: string
  assets: Record<string, string>
}

const EMPTY_COVER: ArtifactDoc = { title: '', blocks: [] }

export const paletteOf = (value: unknown): Palette =>
  PALETTES.find((palette) => palette === value) ?? 'lavender'

export const artifactOf = (record: ArtifactRecord | undefined): ArtifactRow | null => {
  if (!isAlive(record) || record.kind !== 'artifact') return null
  const cover = valueOf(record, 'cover')
  const projectPath = refOf(record, 'projectPath')

  return {
    id: record.id,
    title: textOf(record, 'title'),
    kind: textOf(record, 'kind') || 'report',
    palette: paletteOf(valueOf(record, 'palette')),
    project: refOf(record, 'project'),
    projectPath,
    // Без проекта страницы делали мимо разговоров IDE, до ADR 0282: их место - Home.
    place: textOf(record, 'place') || (projectPath === null ? HOME_PLACE : ''),
    access: textOf(record, 'access') === 'public' ? 'public' : 'private',
    slug: refOf(record, 'slug'),
    guests: valueOf(record, 'guests') !== false,
    createdAt: numberOf(record, 'createdAt') ?? 0,
    changedAt: numberOf(record, 'changedAt') ?? 0,
    seenAt: numberOf(record, 'seenAt') ?? 0,
    version: textOf(record, 'version'),
    publicVersion: textOf(record, 'publicVersion') || textOf(record, 'version'),
    cover: isRecord(cover) ? (cover as unknown as ArtifactDoc) : EMPTY_COVER,
    trashedAt: numberOf(record, 'trashedAt') || null,
  }
}

const AUTHORS = ['user', 'ai', 'claude', 'codex', 'antigravity', 'kimi', 'opencode'] as const

export const versionOf = (record: ArtifactRecord | undefined): VersionRow | null => {
  if (!isAlive(record) || record.kind !== 'artver') return null
  const assets = valueOf(record, 'assets')
  const author = textOf(record, 'author')

  return {
    id: record.id,
    artifact: textOf(record, 'artifact'),
    at: numberOf(record, 'at') ?? 0,
    number: numberOf(record, 'number') ?? 0,
    note: textOf(record, 'note'),
    author: AUTHORS.find((one) => one === author) ?? 'ai',
    file: textOf(record, 'file'),
    assets: isRecord(assets)
      ? Object.fromEntries(
          Object.entries(assets).filter(
            (pair): pair is [string, string] => typeof pair[1] === 'string',
          ),
        )
      : {},
  }
}

const placeOf = (value: unknown): Place | null => {
  if (!isRecord(value)) return null
  if (typeof value['block'] === 'string') return { block: value['block'] }
  if (typeof value['quote'] !== 'string') return null

  return {
    quote: value['quote'],
    ...(typeof value['before'] === 'string' && { before: value['before'] }),
    ...(typeof value['after'] === 'string' && { after: value['after'] }),
  }
}

const messageOf = (value: unknown): Message | null => {
  if (!isRecord(value)) return null
  const { id, uid, by, ai, time, text } = value
  if (typeof id !== 'string' || typeof uid !== 'string' || typeof text !== 'string') return null

  return {
    id,
    uid,
    by: typeof by === 'string' ? by : '',
    ...(typeof ai === 'string' && { ai }),
    time: typeof time === 'number' ? time : 0,
    text,
    ...(value['gone'] === true && { gone: true }),
  }
}

/** Ветка автора к своей странице: её видит только он - метка mine. */
export const noteOf = (
  record: ArtifactRecord | undefined,
): (Thread & { artifact: string }) | null => {
  if (!isAlive(record) || record.kind !== 'artnote') return null
  const at = placeOf(valueOf(record, 'at'))
  const messages = valueOf(record, 'messages')
  if (!at || !Array.isArray(messages)) return null

  return {
    id: record.id,
    artifact: textOf(record, 'artifact'),
    at,
    resolved: flagOf(record, 'resolved'),
    mine: true,
    messages: messages.flatMap((one) => messageOf(one) ?? []),
  }
}
