import { hostOfUrl } from '@shared/secret-sites'
import type { SecretDraft, SecretsCode } from '@shared/secrets'
import { ENV_NAME, SECRET_KINDS, SECRET_ACCESS, SECRET_LIMITS } from '@shared/secrets'

import { placeOfScope } from './secret-folders'
import type { SecretEntry } from './secret-records'
import { parseTotp } from './totp'

export type DraftValues =
  { ok: true; values: Record<string, unknown> } | { ok: false; code: SecretsCode }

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

  if (list.length > SECRET_LIMITS.urls) throw new DraftError('tooMany')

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

const fieldsOf = (draft: SecretDraft, current: SecretEntry | null) => {
  if (draft.fields.length > SECRET_LIMITS.fields) throw new DraftError('tooMany')

  return draft.fields.map((field) => {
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
}

const varsOf = (draft: SecretDraft, current: SecretEntry | null) => {
  if (draft.vars.length > SECRET_LIMITS.vars) throw new DraftError('tooMany')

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

    const values: Record<string, unknown> = {
      place: placeOfScope(draft.scope, place),
      folder: draft.folder ?? '',
      type: current?.kind ?? draft.kind,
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

    if (JSON.stringify(values).length > SECRET_LIMITS.record) throw new DraftError('tooLong')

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
