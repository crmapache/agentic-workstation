import type { RandomBelow } from '@shared/secret-password'
import { hostOfUrl } from '@shared/secret-sites'
import type { SecretDraft, SecretEntryView } from '@shared/secrets'
import { ENV_NAME, DEFAULT_SECRET_ACCESS } from '@shared/secrets'

import type { EntryPlace } from '../vault.types'
import type { IconOwner } from '../vault.utils'
import { UNTOUCHED, UINT32_RANGE } from './EntryForm.constants'
import type {
  VarDraft,
  FormParts,
  FieldDraft,
  SecretState,
  FormProblems,
  EntryFormState,
} from './EntryForm.types'

/**
 * Форма записи: правка - из того, что окно о ней знает; новая - логин этого проекта или раздела
 * и папки, из которой её начали (place).
 */
export const formOf = (
  entry: SecretEntryView | null,
  isHome: boolean,
  place: EntryPlace | null = null,
): EntryFormState => ({
  id: entry?.id ?? null,
  kind: entry?.kind ?? 'login',
  // В Home своих записей нет: всё, что заведено в нём, видно во всех проектах.
  scope: isHome ? 'everywhere' : (entry?.scope ?? place?.scope ?? 'project'),
  folder: entry ? entry.folder : (place?.folder ?? null),
  icon: entry?.icon ?? null,
  title: entry?.title ?? '',
  sites: entry?.urls.join('\n') ?? '',
  username: entry?.username ?? '',
  password: UNTOUCHED,
  totp: UNTOUCHED,
  note: UNTOUCHED,
  saved: {
    password: entry?.hasPassword ?? false,
    totp: entry?.hasTotp ?? false,
    note: entry?.hasNote ?? false,
  },
  // Значение открытого поля окно знает; у скрытого оно пустое - его открывает только «глаз».
  fields: (entry?.fields ?? []).map((field) => ({
    id: field.id,
    name: field.name,
    hidden: field.hidden,
    text: field.hidden ? '' : field.value,
    filled: field.hidden,
  })),
  vars: (entry?.vars ?? []).map((one) => ({
    id: one.id,
    name: one.name,
    text: '',
    filled: one.filled,
  })),
  access: entry?.access ?? DEFAULT_SECRET_ACCESS,
})

/** Секрет в черновик: стёрт - пустая строка, набран - набранное, не тронут - undefined. */
export const secretValue = ({ text, removed }: SecretState): string | undefined =>
  removed ? '' : text || undefined

/** Значение поля или переменной: сохранённое, которого не трогали, - undefined («оставить»). */
const keptValue = ({ text, filled }: { text: string; filled: boolean }): string | undefined =>
  filled && text === '' ? undefined : text

/** Строка поля или переменной, в которую ничего не вписали: в черновик она не идёт. */
const isBlank = ({ name, text, filled }: { name: string; text: string; filled: boolean }) =>
  name.trim() === '' && text === '' && !filled

/** Сайты из поля: по одному на строку, без пустых. */
export const siteLines = (sites: string): string[] =>
  sites
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

/**
 * Части формы на виду. У новой - по виду записи; у правки - ещё и то, что в записи уже есть
 * (поля у ключей API завёл ИИ): спрятанное потерялось бы из виду, но не из черновика.
 */
export const formParts = (state: EntryFormState): FormParts => {
  const isNew = state.id === null
  const hasLogin =
    state.sites.trim() !== '' || state.username !== '' || state.saved.password || state.saved.totp

  return {
    login: state.kind === 'login' || (!isNew && hasLogin),
    fields: state.kind !== 'env' || (!isNew && state.fields.length > 0),
    vars: state.kind === 'env' || (!isNew && state.vars.length > 0),
  }
}

/** Форма - как владелец значка: подбор идёт за тем, что в ней набрано прямо сейчас. */
export const formIconOwner = (state: EntryFormState): IconOwner => {
  const parts = formParts(state)

  return {
    kind: state.kind,
    icon: state.icon,
    title: state.title,
    urls: parts.login ? siteLines(state.sites) : [],
    vars: parts.vars ? state.vars.map((one) => one.name) : [],
  }
}

/** Что не так в форме до отправки. Пустые строки полей и переменных не в счёт - их не шлют. */
export const formProblems = (state: EntryFormState): FormProblems => {
  const parts = formParts(state)
  const fields: FormProblems['fields'] = {}
  const vars: FormProblems['vars'] = {}

  if (parts.fields) {
    for (const field of state.fields) {
      if (!isBlank(field) && field.name.trim() === '') fields[field.id] = 'nameRequired'
    }
  }

  if (parts.vars) {
    for (const one of state.vars) {
      const name = one.name.trim()

      if (isBlank(one)) continue
      if (!name) vars[one.id] = 'nameRequired'
      else if (!ENV_NAME.test(name)) vars[one.id] = 'envName'
    }
  }

  return {
    title: state.title.trim() === '',
    badSites: parts.login ? siteLines(state.sites).filter((line) => !hostOfUrl(line)) : [],
    fields,
    vars,
  }
}

/** Можно ли отправлять: ни одной беды в форме. */
export const isSendable = (problems: FormProblems): boolean =>
  !problems.title &&
  problems.badSites.length === 0 &&
  Object.keys(problems.fields).length === 0 &&
  Object.keys(problems.vars).length === 0

const fieldDraft = (field: FieldDraft): SecretDraft['fields'][number] => ({
  id: field.id,
  name: field.name.trim(),
  hidden: field.hidden,
  value: keptValue(field),
})

const varDraft = (one: VarDraft): SecretDraft['vars'][number] => ({
  id: one.id,
  name: one.name.trim(),
  value: keptValue(one),
})

/**
 * Черновик для главного процесса (SecretDraft). У новой записи уходит только то, что есть у её
 * вида: пароль, набранный до смены вида на заметку, не сохранится тайком. У правки - всё.
 */
export const draftOf = (state: EntryFormState): SecretDraft => {
  const parts = formParts(state)

  return {
    id: state.id,
    scope: state.scope,
    folder: state.folder,
    kind: state.kind,
    icon: state.icon,
    title: state.title.trim(),
    urls: parts.login ? siteLines(state.sites) : [],
    username: parts.login ? state.username.trim() : '',
    password: parts.login ? secretValue(state.password) : undefined,
    totp: parts.login ? secretValue(state.totp) : undefined,
    note: secretValue(state.note),
    fields: parts.fields ? state.fields.filter((field) => !isBlank(field)).map(fieldDraft) : [],
    vars: parts.vars ? state.vars.filter((one) => !isBlank(one)).map(varDraft) : [],
    access: state.access,
  }
}

/**
 * Случайное целое ниже below из 32-битных чисел источника без перекоса: числа из неполного
 * последнего круга отбрасываются, иначе младшие остатки выпадали бы чаще.
 */
export const randomBelowFrom =
  (fill: (values: Uint32Array<ArrayBuffer>) => void): RandomBelow =>
  (below) => {
    if (below <= 1) return 0

    const limit = UINT32_RANGE - (UINT32_RANGE % below)
    const values = new Uint32Array(1)

    for (;;) {
      fill(values)

      const value = values[0] ?? 0

      if (value < limit) return value % below
    }
  }

/** Случайность генератора паролей в окне - криптографическая (crypto.getRandomValues). */
export const cryptoRandomBelow: RandomBelow = randomBelowFrom((values) => {
  crypto.getRandomValues(values)
})
