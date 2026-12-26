import type { CalendarSource, CalendarSourceDraft } from '@shared/calendar'
import { icsUrl, icsMask } from '@shared/calendar-parse'

import type { Vault } from '../storage/vault'
import { icsSecretKey } from './calendar-store'

/** Поля, от которых зависит чтение: их правка - прочитать заново. */
const specKey = (source: CalendarSource): string => {
  const {
    id: _id,
    name: _name,
    color: _color,
    visible: _visible,
    inOverlaps: _in,
    needsSetup: _setup,
    ...spec
  } = source

  return JSON.stringify(spec)
}

/**
 * Какой это календарь: аккаунт, страница в профиле Chrome, приложение. Только их смена делает прежние
 * встречи чужими. Инструкции, вход, пояс, запасной экран, недели и кто читает - это «как читать»: снимок
 * остаётся. ИИ читает только вперёд, и стёртое прошлое взять было бы неоткуда (ADR 0293).
 */
const placeKey = (source: CalendarSource): string => {
  switch (source.kind) {
    case 'google':
      return JSON.stringify([source.connectorId, source.calendarIds])
    case 'ics':
      return source.urlMask
    case 'ai-browser':
      return JSON.stringify([source.profile, source.url])
    case 'ai-screen':
      return source.app
  }
}

export type DraftResult =
  | {
      ok: true
      source: CalendarSource
      /** Поменялось что-то в чтении: источник пора прочитать заново. */
      changed: boolean
      /** Это уже другой календарь: прежние встречи - не его. */
      replaced: boolean
    }
  | { ok: false; code: 'invalid' | 'vault-unavailable' }

/**
 * Источник из формы: у ICS полная ссылка уходит в хранилище секретов, в источник - маска хоста.
 */
export const sourceOfDraft = async (
  draft: CalendarSourceDraft,
  previous: CalendarSource | null,
  id: string,
  vault: Vault,
): Promise<DraftResult> => {
  let source: CalendarSource

  if (draft.kind === 'ics') {
    const url = draft.url ? icsUrl(draft.url) : null

    if (!url && (!previous || previous.needsSetup)) return { ok: false, code: 'invalid' }
    if (url && !vault.available) return { ok: false, code: 'vault-unavailable' }
    if (url) await vault.set(icsSecretKey(id), url.href)

    const urlMask = url ? icsMask(url) : previous?.kind === 'ics' ? previous.urlMask : ''

    // Полная ссылка - только в хранилище: в источник (диск, окно) идёт маска хоста.
    const { url: _url, ...rest } = draft

    source = { ...rest, id, kind: 'ics', urlMask }
  } else {
    source = { ...draft, id }
  }

  const replaced =
    !previous ||
    previous.needsSetup === true ||
    previous.kind !== source.kind ||
    placeKey(previous) !== placeKey(source) ||
    (draft.kind === 'ics' && draft.url !== '')

  return {
    ok: true,
    source,
    changed: replaced || specKey(previous) !== specKey(source),
    replaced,
  }
}
