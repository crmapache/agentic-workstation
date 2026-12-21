import type { SecretDraft, SecretEntryView } from '@shared/secrets'

import type { Command, CommandArgs } from '@agentic-workstation/remote-protocol/commands'

import type { BridgePorts } from './bridge-ports'
import type { Outcome } from './command-ledger'
import type { VaultSources } from './desk-ports'
import type { Redact } from './fit'
import { done, fail } from './outcomes'
import type { ProjectKeys } from './project-keys'
import { READ_BUDGET } from './reads-fit'
import { vaultWire } from './vault-wire'

export type VaultCommand = Extract<Command, { name: `vault.${string}` }>

type FillArgs = CommandArgs<'vault.fill'>

/** Отказ IDE, у которой стола ещё нет (хранилище не поднялось). */
const NOT_READY = 'notSupported'

/**
 * Запись формой окна, где меняется только названное: секретные значения undefined - книга
 * оставит прежние (secret-drafts.ts), как у окна, которое их не знает. Поле или переменную, которых
 * в записи уже нет (их убрали, пока телефон смотрел), - null: вписывать некуда.
 */
const draftOf = (entry: SecretEntryView, args: FillArgs): SecretDraft | null => {
  const fields = new Map(args.fields.map((one) => [one.id, one.value]))
  const vars = new Map(args.vars.map((one) => [one.id, one.value]))

  if ([...fields.keys()].some((id) => !entry.fields.some((field) => field.id === id))) return null
  if ([...vars.keys()].some((id) => !entry.vars.some((one) => one.id === id))) return null

  return {
    id: entry.id,
    scope: entry.scope,
    folder: entry.folder,
    kind: entry.kind,
    icon: entry.icon,
    title: entry.title,
    urls: [...entry.urls],
    username: args.username ?? entry.username,
    password: args.password,
    totp: args.totp,
    note: args.note,
    fields: entry.fields.map(({ id, name, hidden }) => ({
      id,
      name,
      hidden,
      value: fields.get(id),
    })),
    vars: entry.vars.map(({ id, name }) => ({ id, name, value: vars.get(id) })),
    access: entry.access,
  }
}

/**
 * Хранилище секретов с телефона (ADR 0260): записи открытого проекта и общие без значений, и
 * вписать значения - тем же SecretsService.save, что форма окна (проверка, потолок записи, облако).
 * Прочитать секрет телефон не может: такой команды нет, а в ответах только «заполнено».
 */
export class VaultCommands {
  constructor(
    private readonly ports: BridgePorts,
    private readonly keys: () => ProjectKeys,
    private readonly redact: () => Redact,
  ) {}

  async run(command: VaultCommand): Promise<Outcome> {
    const vault = this.ports.desk?.sources?.vault

    if (!vault) return fail('refused', NOT_READY)

    const keys = this.keys()
    const path = keys.openPathOf(command.args.projectKey)

    // Хранилище - вид открытого проекта, как у окна: у закрытого его записей не видно.
    if (!path) return fail(keys.pathOf(command.args.projectKey) ? 'notOpen' : 'notFound')

    switch (command.name) {
      case 'vault.list':
        return done(vaultWire(await vault.view(path), READ_BUDGET, this.redact()))
      case 'vault.fill':
        return this.fill(vault, path, command.args)
    }
  }

  private async fill(vault: VaultSources, path: string, args: FillArgs): Promise<Outcome> {
    const named =
      [args.username, args.password, args.totp, args.note].some((one) => one !== undefined) ||
      args.fields.length > 0 ||
      args.vars.length > 0

    // Ни одного значения: записывать нечего, а «сохранено» сдвинуло бы время правки записи зря.
    if (!named) return fail('badArgs')

    const view = await vault.view(path)

    if (!view.available) return fail('refused', 'vault.noKeychain')

    const entry = view.entries.find((one) => one.id === args.entryId)

    if (!entry) return fail('notFound')

    const draft = draftOf(entry, args)

    if (!draft) return fail('refused', 'vault.fieldGone')

    const saved = await vault.save(path, draft)

    // Слова отказа - своим разделом у телефона: «слишком длинно» у записи - не то, что у задания.
    return saved.ok ? done() : fail('refused', `vault.${saved.code}`)
  }
}
