import { randomUUID } from 'node:crypto'

import { isSecretIcon, GENERAL_ICONS } from '@shared/secret-icons'
import { hostOfUrl } from '@shared/secret-sites'
import type { SecretDraft, SecretsCode } from '@shared/secrets'
import { ENV_NAME } from '@shared/secrets'
import { SERVICE_CATALOG } from '@shared/service-catalog.generated'

import { HOME_PLACE } from '../workspace/project-places'
import { SecretError } from './secret-access'
import { folderNamed, folderOfEntry } from './secret-folders'
import type { SecretEntry, SecretFolder } from './secret-records'

/**
 * Правка записи, которую просит ИИ (ADR 0252): только то, что он и так видит, - заголовок,
 * значок, сайты, логин, папка, открытые поля и имена переменных. Секретных значений и доступа
 * записи здесь нет: значение он не знает, а доступ - решение человека.
 */
export type SecretChange = {
  title?: string | undefined
  /** Значок (shared/secret-icons.ts); пустая строка - подбирать самому. */
  icon?: string | undefined
  addSites: string[]
  removeSites: string[]
  /** Пустая строка стирает логин. */
  username?: string | undefined
  /** undefined - как есть, пустая строка - без папки, имя - живая папка раздела записи. */
  folder?: string | undefined
  /** Открытые свои поля: имя - значение; нового имени - новое открытое поле. */
  fields: Record<string, string>
  /** Свои поля и переменные по имени - вместе со значениями. */
  removeFields: string[]
  /** Новые переменные записи ключей - без значений: их вписывает человек. */
  addVars: string[]
}

/**
 * Черновик формы из правки и строки для карточки человека. widens - пароль записи пойдёт и на
 * новые сайты (у записи без сайтов он и так шёл везде, новый сайт его сужает); anySite - сайтов не осталось, и секрет входа пойдёт на любую страницу
 * (`siteMatches`); newVars - переменные, которые человек допишет.
 */
export type ChangePlan = {
  draft: SecretDraft
  lines: string[]
  widens: boolean
  anySite: boolean
  newVars: string[]
}

const NONE = '(none)'

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Своё поле по имени: сначала точное, потом без регистра - так его называет ИИ. */
const byName = <T extends { name: string }>(list: readonly T[], name: string): T | undefined =>
  list.find((one) => one.name === name.trim()) ?? list.find((one) => sameName(one.name, name))

/** Запись как форма окна: секретные значения undefined - книга оставит прежние. */
const draftOf = (entry: SecretEntry, folder: string | null): SecretDraft => ({
  id: entry.id,
  scope: entry.place === HOME_PLACE ? 'everywhere' : 'project',
  folder,
  kind: entry.kind,
  icon: entry.icon || null,
  title: entry.title,
  urls: [...entry.urls],
  username: entry.username,
  fields: entry.fields.map(({ id, name, hidden }) => ({ id, name, hidden })),
  vars: entry.vars.map(({ id, name }) => ({ id, name })),
  access: entry.access,
})

const AUTO_ICON = 'automatic'

/** Значок: незнакомый - отказ с именами, из которых модель выберет, а не молча подобранный. */
const changeIcon = (entry: SecretEntry, wanted: string, draft: SecretDraft): string[] => {
  const raw = wanted.trim().toLowerCase()
  const icon = raw === AUTO_ICON ? '' : raw

  if (icon && !isSecretIcon(icon))
    throw new SecretError(
      `No icon "${wanted}". Services: ${SERVICE_CATALOG.map((one) => one.id).join(', ')}. General: ${GENERAL_ICONS.join(', ')}. Empty picks it by title and site.`,
    )

  if (icon === entry.icon) return []

  draft.icon = icon || null

  return [`icon: ${entry.icon || AUTO_ICON} → ${icon || AUTO_ICON}`]
}

const siteHost = (site: string): string => {
  const host = hostOfUrl(site)

  if (!host) throw new SecretError(`"${site}" is not a site address.`)

  return host
}

/** Сайты: сначала убрать (по хосту, как сверяет `siteMatches`), потом добавить новые хосты. */
const changeSites = (entry: SecretEntry, change: SecretChange, draft: SecretDraft) => {
  const lines: string[] = []

  for (const site of change.removeSites) {
    const host = siteHost(site)
    const gone = draft.urls.filter((url) => hostOfUrl(url) === host)

    if (!gone.length)
      throw new SecretError(
        `"${entry.title}" has no site ${host}. Its sites: ${entry.urls.join(', ') || 'none'}.`,
      )

    draft.urls = draft.urls.filter((url) => !gone.includes(url))
    lines.push(...gone.map((url) => `- site ${url}`))
  }

  let widens = false

  for (const site of change.addSites) {
    const host = siteHost(site)

    if (draft.urls.some((url) => hostOfUrl(url) === host)) continue

    draft.urls.push(site.trim())
    lines.push(`+ site ${site.trim()}`)
    widens = entry.urls.length > 0
  }

  return { lines, widens, anySite: entry.urls.length > 0 && draft.urls.length === 0 }
}

const changeFolder = (
  entry: SecretEntry,
  wanted: string,
  folders: ReadonlyMap<string, SecretFolder>,
  draft: SecretDraft,
): string[] => {
  const current = folderOfEntry(entry, folders)
  const next = wanted.trim() ? folderNamed([...folders.values()], entry.place, wanted) : null

  if (wanted.trim() && !next)
    throw new SecretError(
      `No folder "${wanted}" next to "${entry.title}". Call vault_list to see the folders.`,
    )

  if ((next?.id ?? null) === (current?.id ?? null)) return []

  draft.folder = next?.id ?? null

  return [`folder: ${current?.name ?? NONE} → ${next?.name ?? NONE}`]
}

/** Убрать свои поля и переменные по имени: значение уходит вместе с ними. */
const removeFields = (entry: SecretEntry, names: string[], draft: SecretDraft): string[] =>
  names.map((name) => {
    const field = byName(draft.fields, name)

    if (field) {
      draft.fields = draft.fields.filter((one) => one !== field)

      return `- field ${field.name}${field.hidden ? ' (secret, its value goes too)' : ''}`
    }

    const variable = byName(draft.vars, name)

    if (!variable)
      throw new SecretError(`"${entry.title}" has no field or variable "${name}" to remove.`)

    draft.vars = draft.vars.filter((one) => one !== variable)

    return `- variable ${variable.name} (its value goes too)`
  })

/** Открытые поля: значение видно и модели, и окну. Скрытое поле - секрет, его пишет человек. */
const setFields = (entry: SecretEntry, fields: Record<string, string>, draft: SecretDraft) =>
  Object.entries(fields).flatMap(([raw, value]) => {
    const name = raw.trim()

    if (!name) throw new SecretError('A field needs a name.')

    const field = byName(draft.fields, name)

    if (!field && byName(entry.fields, name))
      throw new SecretError(`Field "${name}" cannot be both removed and set in one change.`)

    if (!field) {
      draft.fields.push({ id: randomUUID(), name, hidden: false, value })

      return [`+ field ${name}: ${value}`]
    }

    if (field.hidden)
      throw new SecretError(
        `"${field.name}" is a secret field of "${entry.title}": the person fills it in the Vault. Only open fields can be set.`,
      )

    const before = byName(entry.fields, field.name)?.value ?? ''

    if (before === value) return []

    field.value = value

    return [`field ${field.name}: ${before || NONE} → ${value || NONE}`]
  })

const addVars = (entry: SecretEntry, names: string[], draft: SecretDraft): string[] => {
  if (names.length && entry.kind !== 'env')
    throw new SecretError(`"${entry.title}" is not a keys entry: variables belong to kind env.`)

  return names.flatMap((raw) => {
    const name = raw.trim()

    if (!ENV_NAME.test(name))
      throw new SecretError(`"${raw}" is not a variable name, like STRIPE_KEY.`)

    if (draft.vars.some((one) => one.name === name)) return []

    draft.vars.push({ id: randomUUID(), name, value: '' })

    return [`+ variable ${name} (you type its value in the Vault)`]
  })
}

/**
 * Правка поверх записи: черновик для `SecretsService.save` и что именно поменяется. Ошибка -
 * отказ словами модели до вопроса человеку; правка без перемен - тоже отказ: карточка ни о чём
 * человеку не нужна. folders - живые папки, видные в проекте.
 */
export const planChange = (
  entry: SecretEntry,
  change: SecretChange,
  folders: ReadonlyMap<string, SecretFolder>,
): ChangePlan => {
  const draft = draftOf(entry, folderOfEntry(entry, folders)?.id ?? null)
  const lines: string[] = []

  if (change.title !== undefined) {
    const title = change.title.trim()

    if (!title) throw new SecretError('The title cannot be empty.')
    if (title !== entry.title) lines.push(`title: ${entry.title} → ${title}`)

    draft.title = title
  }

  if (change.icon !== undefined) lines.push(...changeIcon(entry, change.icon, draft))

  const sites = changeSites(entry, change, draft)

  lines.push(...sites.lines)

  if (change.username !== undefined && change.username.trim() !== entry.username) {
    draft.username = change.username.trim()
    lines.push(`username: ${entry.username || NONE} → ${draft.username || NONE}`)
  }

  if (change.folder !== undefined) lines.push(...changeFolder(entry, change.folder, folders, draft))

  lines.push(...removeFields(entry, change.removeFields, draft))
  lines.push(...setFields(entry, change.fields, draft))

  const varLines = addVars(entry, change.addVars, draft)

  lines.push(...varLines)

  if (!lines.length) throw new SecretError(`Nothing to change in "${entry.title}".`)

  return {
    draft,
    lines,
    widens: sites.widens,
    anySite: sites.anySite,
    newVars: draft.vars
      .filter((one) => !entry.vars.some((had) => had.id === one.id))
      .map((one) => one.name),
  }
}

/** Что за запись удаляется - строками карточки: без значений, только имена заполненного. */
export const entryLines = (entry: SecretEntry, folder: string | null): string[] => {
  const filled = [
    ...(entry.password ? ['password'] : []),
    ...(entry.totp ? ['2FA key'] : []),
    ...(entry.note ? ['note'] : []),
    ...entry.fields.filter((one) => one.value).map((one) => one.name),
    ...entry.vars.filter((one) => one.value).map((one) => one.name),
  ]

  return [
    `${entry.kind} · ${entry.place === HOME_PLACE ? 'shared by all projects' : 'this project'}${folder ? ` · ${folder}` : ''}`,
    ...(entry.urls.length ? [`sites: ${entry.urls.join(', ')}`] : []),
    ...(entry.username ? [`username: ${entry.username}`] : []),
    `filled: ${filled.join(', ') || NONE}`,
  ]
}

/** Отказ формы словами модели: на код окна у неё текста нет. */
export const CHANGE_REFUSALS: Partial<Record<SecretsCode, string>> = {
  noKeychain: 'the system keychain is unavailable',
  notFound: 'the entry is gone',
  badTitle: 'the title is empty',
  badName: 'a field or variable name is empty or repeats',
  badUrl: 'a site is not a web address',
  tooLong: 'the entry would be too big',
  badFolder: 'the folder is not in the section of the entry',
}
