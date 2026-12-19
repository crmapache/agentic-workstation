import type { SecretsCode } from '@shared/secrets'

import { SecretError } from './secret-access'
import type { SecretAccess, SecretCaller } from './secret-access'
import type { SecretConfirm } from './secret-ask'
import { entryLines, planChange, CHANGE_REFUSALS } from './secret-change'
import type { ChangePlan, SecretChange } from './secret-change'
import { draftValues } from './secret-drafts'
import { folderOfEntry } from './secret-folders'
import type { SecretEntry } from './secret-records'
import type { SecretsService } from './secrets-service'

type Card = Omit<Parameters<SecretConfirm>[0], 'caller' | 'who'>

/** Пояснение карточки правки: что будет с паролем на сайтах и что человеку дописать. */
const changeBody = (plan: ChangePlan): string =>
  [
    'The AI asks to change this Vault entry. Nothing changes until you press Apply.',
    ...(plan.widens ? ['Its password will be typed on the new sites too.'] : []),
    ...(plan.anySite ? ['**No sites are left: its password could be typed on any site.**'] : []),
    ...(plan.newVars.length
      ? [`Then type the values of ${plan.newVars.join(', ')} in the Vault.`]
      : []),
  ].join('\n\n')

/**
 * Правка и удаление записей хранилища по просьбе ИИ (ADR 0252) - только после «да» человека в
 * карточке уведомлений, каждый раз. Вызов ждёт ответа; до нажатия книга не тронута. Пока карточка
 * ждала, запись могли поправить в окне или на другом компьютере - правка ложится на свежую запись
 * и проверяется заново. Записи, закрытые для ИИ, и процессы с допуском (ADR 0177) не правят ничего.
 */
export class SecretEdits {
  /** Ставит связка, когда поднимутся уведомления; до этого правка отказывает. */
  confirm: SecretConfirm | null = null

  constructor(
    private readonly access: SecretAccess,
    private readonly service: SecretsService,
    private readonly now: () => number = Date.now,
  ) {}

  async update(caller: SecretCaller, wanted: string, change: SecretChange, signal: AbortSignal) {
    const entry = await this.editable(caller, wanted)
    const plan = await this.plan(caller, entry, change)
    const card = {
      what: `change “${entry.title}”`,
      lines: plan.lines,
      body: changeBody(plan),
      yes: 'Apply',
    }

    if (!(await this.ask(caller, card, signal)))
      throw new SecretError(`The person did not allow changing "${entry.title}". Nothing changed.`)

    const final = await this.plan(caller, await this.fresh(caller, entry), change)
    const outcome = await this.service.save(caller.projectPath, final.draft)

    if (!outcome.ok)
      throw new SecretError(`"${entry.title}" was not changed: ${refusalOf(outcome.code)}.`)

    return {
      id: entry.id,
      title: final.draft.title,
      changed: final.lines,
      ...(final.newVars.length
        ? { next: `Ask the person to type ${final.newVars.join(', ')} in the Vault.` }
        : {}),
    }
  }

  async remove(caller: SecretCaller, wanted: string, signal: AbortSignal) {
    const entry = await this.editable(caller, wanted)
    const folder = folderOfEntry(entry, await this.service.folders(caller.projectPath))
    const card = {
      what: `delete “${entry.title}”`,
      lines: entryLines(entry, folder?.name ?? null),
      body: 'Deletes this entry on all your computers, together with its secrets. **This cannot be undone.**',
      yes: 'Delete',
    }

    if (!(await this.ask(caller, card, signal)))
      throw new SecretError(`The person did not allow deleting "${entry.title}". Nothing changed.`)

    await this.fresh(caller, entry)

    const outcome = await this.service.remove(caller.projectPath, entry.id)

    if (!outcome.ok)
      throw new SecretError(`"${entry.title}" was not deleted: ${refusalOf(outcome.code)}.`)

    return { deleted: entry.title }
  }

  private async editable(caller: SecretCaller, wanted: string): Promise<SecretEntry> {
    if (caller.only) throw new SecretError('This process may only use its own vault entries.')
    if (!this.service.book.available)
      throw new SecretError('The vault cannot store anything: the system keychain is unavailable.')

    const entry = await this.access.entryOf(caller, wanted)

    if (entry.access === 'deny') throw new SecretError(`The person closed "${entry.title}" to AI.`)

    return entry
  }

  /** Правка поверх записи и та же проверка, что у формы: о правке, которая не ляжет, не спрашиваем. */
  private async plan(caller: SecretCaller, entry: SecretEntry, change: SecretChange) {
    const plan = planChange(entry, change, await this.service.folders(caller.projectPath))
    const place = await this.service.places.keyOf(caller.projectPath)
    const values = draftValues(plan.draft, entry, place, this.now())

    if (!values.ok)
      throw new SecretError(`"${entry.title}" cannot be changed so: ${refusalOf(values.code)}.`)

    return plan
  }

  /** Запись после ответа человека: удалили или закрыли, пока он решал, - ничего не делаем. */
  private async fresh(caller: SecretCaller, entry: SecretEntry): Promise<SecretEntry> {
    const fresh = await this.service.find(caller.projectPath, entry.id)

    if (!fresh || fresh.access === 'deny')
      throw new SecretError(
        `"${entry.title}" was deleted or closed to AI while the person was deciding. Nothing changed.`,
      )

    return fresh
  }

  private ask(caller: SecretCaller, card: Card, signal: AbortSignal): Promise<boolean> {
    if (!this.confirm)
      throw new SecretError('The person must confirm this, but the IDE cannot ask right now.')

    return this.confirm({ caller, who: this.access.whoOf(caller), ...card }, signal)
  }
}

const refusalOf = (code: SecretsCode): string => CHANGE_REFUSALS[code] ?? code
