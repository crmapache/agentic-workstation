import { isRecord } from '@shared/records'
import type { Tool } from '@modelcontextprotocol/sdk/types.js'

import { stringArg, ArgumentError, stringListArg } from '../native-tools'
import type { SecretChange } from '../../../secrets/secret-change'

/** Строка, где пустая - тоже ответ (стереть логин, вынуть из папки); нет ключа - undefined. */
const textArg = (args: Record<string, unknown>, key: string): string | undefined => {
  const value = args[key]

  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new ArgumentError(`"${key}" must be a string`)

  return value
}

/** Открытые поля { имя: значение }: значения - строки. */
const fieldsArg = (args: Record<string, unknown>): Record<string, string> => {
  const value = args['fields']

  if (value === undefined || value === null) return {}

  if (!isRecord(value) || !Object.values(value).every((one) => typeof one === 'string'))
    throw new ArgumentError('"fields" must be an object { name: value } with string values.')

  return value as Record<string, string>
}

/** Правка записи из аргументов vault_update (ADR 0252). */
export const changeArg = (args: Record<string, unknown>): SecretChange => ({
  title: stringArg(args, 'title'),
  icon: textArg(args, 'icon'),
  addSites: stringListArg(args, 'add_sites'),
  removeSites: stringListArg(args, 'remove_sites'),
  username: textArg(args, 'username'),
  folder: textArg(args, 'folder'),
  fields: fieldsArg(args),
  removeFields: stringListArg(args, 'remove_fields'),
  addVars: stringListArg(args, 'add_variables'),
})

/** Схема входа vault_update: всё, кроме entry, - по желанию. */
export const CHANGE_SCHEMA: Tool['inputSchema'] = {
  type: 'object',
  properties: {
    entry: { type: 'string', description: 'Id or exact title from vault_list.' },
    title: { type: 'string' },
    icon: {
      type: 'string',
      description:
        'Icon id: a service (github, jira, google-drive, ...) or general (laptop, router, bank, ...). Empty: picked by title and site, which is right for most entries.',
    },
    add_sites: {
      type: 'array',
      items: { type: 'string' },
      description: 'Sites to add; its password then goes to them too.',
    },
    remove_sites: { type: 'array', items: { type: 'string' } },
    username: { type: 'string', description: 'New login; empty clears it.' },
    folder: {
      type: 'string',
      description: 'Existing folder of its section (vault_list); empty takes it out of its folder.',
    },
    fields: {
      type: 'object',
      additionalProperties: { type: 'string' },
      description: 'Open fields to set or add: { name: value }. Never secrets.',
    },
    remove_fields: {
      type: 'array',
      items: { type: 'string' },
      description: 'Own fields or variables to remove, with their values.',
    },
    add_variables: {
      type: 'array',
      items: { type: 'string' },
      description: 'Keys entries: new variable names; the person types their values in the Vault.',
    },
  },
  required: ['entry'],
}
