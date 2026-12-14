import type { ScenarioScope } from '@shared/scenarios'

const DRAFT_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

const DRAFT_ID_LENGTH = 16

/** Номер запроса черновика: по нему отменяют, и по нему же выбрасывают ответ, который опоздал. */
export const freshDraftId = (): string =>
  [...crypto.getRandomValues(new Uint8Array(DRAFT_ID_LENGTH))]
    .map((byte) => DRAFT_ID_ALPHABET[byte % DRAFT_ID_ALPHABET.length] ?? '')
    .join('')

/** Отказ писателя сценариев словом, на которое у окна есть текст; всё прочее - слова самого CLI. */
export type DraftErrorCode =
  'noClaude' | 'noCli' | 'outdated' | 'timeout' | 'empty' | 'unreadable' | 'failed'

// Record, а не массив: новый код отказа не соберётся, пока его не впишут сюда, - иначе отказ
// молча стал бы словами CLI вместо своего текста.
const DRAFT_ERROR_CODES: Record<DraftErrorCode, true> = {
  noClaude: true,
  noCli: true,
  outdated: true,
  timeout: true,
  empty: true,
  unreadable: true,
  failed: true,
}

export const draftErrorCode = (error: string): DraftErrorCode | null =>
  Object.hasOwn(DRAFT_ERROR_CODES, error) ? (error as DraftErrorCode) : null

/** Полка нового сценария: проектной нет, когда папки проекта нет на месте. */
export const scopeFor = (scope: ScenarioScope, canShare: boolean): ScenarioScope =>
  canShare ? scope : 'user'
