import { hostOfUrl } from '@shared/secret-sites'
import type { SecretDraft, SecretsCode } from '@shared/secrets'
import { ENV_NAME, SECRET_KINDS, SECRET_ACCESS, SECRET_LIMITS } from '@shared/secrets'

import { MAX_SEALED_TEXT_BYTES } from '@agentic-workstation/cloud-protocol/node-seal'

import { placeOfScope } from './secret-folders'
import type { SecretEntry } from './secret-records'
import { parseTotp } from './totp'

export type DraftValues =
  { ok: true; values: Record<string, unknown> } | { ok: false; code: SecretsCode }

/**
 * Потолок значений записи в байтах (ADR 0172). Запись уходит в облако одним шифром, а сверх
 * значений в нём рамка: вид, имена полей и отметка часов у каждого поля - около 30 байт на поле,
 * полей полтора десятка. Запас под рамку - с лихвой. Сайты, свои поля и переменные не считаются
 * штуками: держит только размер, и запись, принятая здесь, облаком тоже будет принята.
 */
const RECORD_BYTES = MAX_SEALED_TEXT_BYTES - 2_048

class DraftError extends Error {
  constructor(readonly code: SecretsCode) {
    super(code)
  }
}

const limited = (text: string, max: number): string => {
  if (text.length > max) throw new DraftError('tooLong')

  return text
}

/** Секретное значение: undefined - оставить прежнее (окно его не знает), строка - заменить. */
const secretOf = (next: string | undefined, current: string, max: number): string =>
  next === undefined ? current : limited(next, max)

const urlsOf = (urls: readonly string[]): string[] => {
  const list = urls.map((url) => url.trim()).filter(Boolean)

  for (const url of list) {
    limited(url, SECRET_LIMITS.url)

    if (!hostOfUrl(url)) throw new DraftError('badUrl')
  }

  return list
}

const totpOf = (next: string | undefined, current: string): string => {
  const value = secretOf(next, current, SECRET_LIMITS.totp).trim()

  if (value && next !== undefined && !parseTotp(value)) throw new DraftError('badTotp')

  return value
}

const fieldsOf = (draft: SecretDraft, current: SecretEntry | null) =>
  draft.fields.map((field) => {
    const name = limited(field.name.trim(), SECRET_LIMITS.fieldName)

    if (!name || !field.id) throw new DraftError('badName')

    const before = current?.fields.find((one) => one.id === field.id)?.value ?? ''

    return {
      id: field.id,
      name,
      hidden: field.hidden,
      value: secretOf(field.value, before, SECRET_LIMITS.fieldValue),
    }
  })

const varsOf = (draft: SecretDraft, current: SecretEntry | null) => {
  const names = new Set<string>()

  return draft.vars.map((one) => {
    const name = one.name.trim()

    if (!one.id || !ENV_NAME.test(name) || names.has(name)) throw new DraftError('badName')

    names.add(name)

    const before = current?.vars.find((other) => other.id === one.id)?.value ?? ''

    return { id: one.id, name, value: secretOf(one.value, before, SECRET_LIMITS.fieldValue) }
  })
}

/**
 * Запись из формы окна - полями для книги. Секретные значения, которых окно не знает
 * (undefined), берутся из нынешней записи. place - ключ места открытого проекта: «везде» -
 * Home. Папку (того же места) проверяет сервис: здесь её id идёт как есть. Вид у сохранённой записи не меняется: форма другого вида потеряла бы её поля.
 */
export const draftValues = (
  draft: SecretDraft,
  current: SecretEntry | null,
  place: string,
  now: number,
): DraftValues => {
  try {
    const title = limited(draft.title.trim(), SECRET_LIMITS.title)

    if (!title) throw new DraftError('badTitle')
    if (!SECRET_KINDS.includes(draft.kind) || !SECRET_ACCESS.includes(draft.access))
      throw new DraftError('badName')

    const target = { place: placeOfScope(draft.scope, place), folder: draft.folder ?? '' }
    // Место считается среди соседей: в другой папке прежнее ничего не значит, и запись встаёт по алфавиту.
    const isElsewhere = current?.place !== target.place || current.folder !== target.folder
    const values: Record<string, unknown> = {
      ...target,
      ...(current?.rank && isElsewhere ? { rank: '' } : {}),
      type: current?.kind ?? draft.kind,
      // Незнакомый значок не отказ: его выбрали в версии новее, и здесь он встанет подобранным.
      icon: limited(draft.icon ?? '', SECRET_LIMITS.icon),
      title,
      urls: urlsOf(draft.urls),
      username: limited(draft.username.trim(), SECRET_LIMITS.username),
      password: secretOf(draft.password, current?.password ?? '', SECRET_LIMITS.password),
      totp: totpOf(draft.totp, current?.totp ?? ''),
      note: secretOf(draft.note, current?.note ?? '', SECRET_LIMITS.note),
      fields: fieldsOf(draft, current),
      vars: varsOf(draft, current),
      access: draft.access,
      ...(current ? {} : { createdAt: now }),
    }

    if (Buffer.byteLength(JSON.stringify(values)) > RECORD_BYTES) throw new DraftError('tooLong')

    return { ok: true, values }
  } catch (error) {
    if (error instanceof DraftError) return { ok: false, code: error.code }

    throw error
  }
}

/**
 * Поля удалённой записи: отметка удаления и пустые секреты. Шифр в облаке остаётся отметкой,
 * чтобы старая копия другого компьютера не вернула запись, но пароля в нём больше нет.
 */
export const DELETED_VALUES: Record<string, unknown> = {
  deleted: true,
  password: '',
  totp: '',
  note: '',
  fields: [],
  vars: [],
  username: '',
  urls: [],
}
