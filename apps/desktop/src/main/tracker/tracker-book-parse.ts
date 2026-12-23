import { isRecord } from '@shared/records'
import type { TrackerSendCode } from '@shared/tracker'

import type { UploadLink } from '../cloud/file-sync'
import type { SyncEntry } from '../cloud/sync-book'
import { fieldsOf } from '../cloud/sync-records'
import type { RunLink, AutoRunLink } from './tracker-book'
import type { RecordKind } from './tracker-records'
import { isTrackerKind } from './tracker-records'

/**
 * Разбор файла трекера: битая запись, привязка или связь пропускается, а не роняет книгу целиком
 * - файл мог оборваться или прийти из более новой версии IDE.
 */

export const entriesOf = (value: unknown): Map<string, SyncEntry<RecordKind>> => {
  const entries = new Map<string, SyncEntry<RecordKind>>()

  if (!isRecord(value)) return entries

  for (const [id, raw] of Object.entries(value)) {
    if (!isRecord(raw) || !isTrackerKind(raw.k)) continue

    entries.set(id, {
      record: { id, kind: raw.k, fields: fieldsOf(raw.f) },
      rev: typeof raw.rev === 'number' && raw.rev >= 0 ? raw.rev : 0,
      dirty: raw.dirty !== false,
      ...(raw.here === true && { here: true }),
    })
  }

  return entries
}

export const stringsOf = (value: unknown): Record<string, string> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (pair): pair is [string, string] => typeof pair[1] === 'string',
        ),
      )
    : {}

export const runsOf = (value: unknown): Record<string, RunLink> => {
  const runs: Record<string, RunLink> = {}

  if (!isRecord(value)) return runs

  for (const [cardId, raw] of Object.entries(value)) {
    if (!isRecord(raw) || typeof raw.queueId !== 'string' || typeof raw.itemId !== 'string')
      continue

    runs[cardId] = {
      queueId: raw.queueId,
      itemId: raw.itemId,
      sentAt: typeof raw.sentAt === 'number' ? raw.sentAt : 0,
      settled: raw.settled === true,
      due: typeof raw.due === 'string' ? raw.due : null,
      ...(raw.placeholder === true && { placeholder: true }),
    }
  }

  return runs
}

export const autoRunsOf = (value: unknown): Record<string, AutoRunLink> => {
  const links: Record<string, AutoRunLink> = {}

  if (!isRecord(value)) return links

  for (const [cardId, raw] of Object.entries(value)) {
    if (!isRecord(raw) || typeof raw.projectPath !== 'string') continue

    links[cardId] = {
      projectPath: raw.projectPath,
      firedFor: typeof raw.firedFor === 'string' ? raw.firedFor : null,
      // Код отказа пишет сама IDE; незнакомый (из более новой версии) окно покажет общим словом.
      failure: typeof raw.failure === 'string' ? (raw.failure as TrackerSendCode) : null,
    }
  }

  return links
}

export const uploadsOf = (value: unknown): Record<string, UploadLink> => {
  const uploads: Record<string, UploadLink> = {}

  if (!isRecord(value)) return uploads

  for (const [fileId, raw] of Object.entries(value)) {
    if (!isRecord(raw) || typeof raw.account !== 'string' || typeof raw.sent !== 'number') continue

    uploads[fileId] = { account: raw.account, sent: Math.max(0, Math.floor(raw.sent)) }
  }

  return uploads
}
