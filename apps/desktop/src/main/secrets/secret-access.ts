import { randomInt, randomUUID } from 'node:crypto'

import { generatePassword, DEFAULT_PASSWORD_RECIPE } from '@shared/secret-password'
import { siteMatches } from '@shared/secret-sites'
import type { SecretUsePurpose } from '@shared/secrets'

import { draftValues } from './secret-drafts'
import { folderViewOf, folderOfEntry } from './secret-folders'
import type { SecretEntry } from './secret-records'
import { aiEntryOf, pickField, fieldNamesOf } from './secret-views'
import type { PickedField } from './secret-views'
import type { SecretsService } from './secrets-service'

/** Отказ, понятный модели: текст уходит ей как есть. Значений секретов в нём нет никогда. */
export class SecretError extends Error {}

/** Кто зовёт: проект и разговор процесса шлюза. */
export type SecretCaller = { projectPath: string; conversationId: string | null }

/** Куда секрет пойдёт: страница (её адрес - для проверки сайта), экран, команда. */
export type SecretUseRequest = {
  purpose: Exclude<SecretUsePurpose, 'copy'>
  where: string
  /** Адрес страницы, куда идёт секрет: пароль входа - только на сайт записи. */
  pageUrl?: string | undefined
  /**
   * Набранное будет видно модели (поле на экране не прячет его): секрет - только после «да»
   * человека, одной карточкой с вопросом доступа.
   */
  shown?: boolean | undefined
}

/** Почему спрашиваем про поле, которое показывает набранное. */
const SHOWN_REASON =
  'The field on screen does not hide what is typed, so the AI would see the value on its next screenshot.'

export type SecretRef = { entry: string; field: string }

/**
 * Вопрос человеку карточкой уведомлений; ответ - value нажатой «разрешить» или null. reason -
 * почему спрашиваем, если не по доступу записи (поле на экране покажет набранное).
 */
export type SecretAsk = (
  ask: { caller: SecretCaller; who: string; title: string; detail: string; reason?: string },
  signal: AbortSignal,
) => Promise<string | null>

export type ResolvedSecret = PickedField & { entry: SecretEntry }

/**
 * Что ИИ может с хранилищем (ADR 0168): список без значений, подстановка по ссылке (значение
 * уходит в страницу, на экран или в команду, но не модели), новый аккаунт с паролем, которого он
 * не видит. Доступ записи: allow - сразу, ask - карточкой (ответ «на этот чат» помнится до
 * выхода), deny - отказ. Каждое использование и отказ - в журнал записи.
 */
export class SecretAccess {
  /** Ставит связка, когда поднимутся уведомления; до этого «спросить» отказывает. */
  ask: SecretAsk | null = null
  /** Имя разговора для журнала и карточки (вкладка, провайдер); ставит связка. */
  conversationName: ((conversationId: string) => string | null) | null = null
  /** Уведомление человеку «допиши запись»; ставит связка, когда поднимутся уведомления. */
  announce: ((caller: SecretCaller, who: string, title: string) => void) | null = null
  private readonly allowedChats = new Set<string>()

  constructor(
    private readonly service: SecretsService,
    private readonly now: () => number = Date.now,
  ) {}

  /** Записи без значений и папки проекта и общие: в папку ИИ кладёт новую запись по имени. */
  async list(caller: SecretCaller) {
    const folders = await this.service.folders(caller.projectPath)
    const entries = await this.service.visible(caller.projectPath)

    return {
      entries: entries.map((entry) => aiEntryOf(entry, folderOfEntry(entry, folders)?.name)),
      folders: [...folders.values()].map(folderViewOf).map(({ name, scope }) => ({ name, scope })),
    }
  }

  /** Значение поля записи для подстановки - после всех проверок доступа. */
  async resolve(
    caller: SecretCaller,
    ref: SecretRef,
    use: SecretUseRequest,
    signal: AbortSignal,
  ): Promise<ResolvedSecret> {
    const entry = await this.entryOf(caller, ref.entry)
    const picked = pickField(entry, ref.field, this.now())

    if (!picked) {
      const names = fieldNamesOf(entry)

      throw new SecretError(
        `"${entry.title}" has no filled field "${ref.field}". It has: ${names.join(', ') || 'nothing filled yet'}.`,
      )
    }

    await this.allow(caller, entry, picked, use, signal)

    return { ...picked, entry }
  }

  /** Все заполненные переменные записи разом - одной проверкой доступа (команда с ключами). */
  async resolveVars(
    caller: SecretCaller,
    wanted: string,
    use: SecretUseRequest,
    signal: AbortSignal,
  ): Promise<Record<string, string>> {
    const entry = await this.entryOf(caller, wanted)
    const vars = entry.vars.filter((one) => one.value)

    if (!vars.length)
      throw new SecretError(`"${entry.title}" has no filled variables. Name the field to use.`)

    const label = vars.map((one) => one.name).join(', ')

    await this.allow(caller, entry, { value: '', label, secret: true }, use, signal)

    return Object.fromEntries(vars.map((one) => [one.name, one.value]))
  }

  /**
   * Новый вход с паролем от генератора: ИИ заводит аккаунт на сайте и вводит пароль ссылкой, не
   * видя его. Запись - в проект разговора или общая.
   */
  async generate(
    caller: SecretCaller,
    request: {
      title: string
      urls: string[]
      username: string
      length: number
      everywhere: boolean
      folder: string | null
    },
  ): Promise<{ id: string; title: string }> {
    const password = generatePassword(
      { ...DEFAULT_PASSWORD_RECIPE, length: request.length },
      randomInt,
    )

    return this.create(caller, { ...request, kind: 'login', password, vars: [] })
  }

  /**
   * Заготовка записи без значений: ИИ просит человека дописать ключ, а не прислать его в чат.
   * Значения человек вписывает в Vault; список покажет их имена, когда они появятся.
   */
  async prepare(
    caller: SecretCaller,
    request: {
      title: string
      kind: 'login' | 'env'
      urls: string[]
      username: string
      vars: string[]
      everywhere: boolean
      folder: string | null
    },
  ): Promise<{ id: string; title: string }> {
    const created = await this.create(caller, {
      ...request,
      password: undefined,
      vars: request.vars.map((name) => ({ id: randomUUID(), name, value: '' })),
    })

    this.announce?.(caller, this.whoOf(caller), created.title)

    return created
  }

  private whoOf(caller: SecretCaller): string {
    return (caller.conversationId && this.conversationName?.(caller.conversationId)) || 'AI'
  }

  private async create(
    caller: SecretCaller,
    request: {
      title: string
      kind: 'login' | 'env'
      urls: string[]
      username: string
      password: string | undefined
      vars: { id: string; name: string; value: string }[]
      everywhere: boolean
      folder: string | null
    },
  ): Promise<{ id: string; title: string }> {
    const { book } = this.service

    if (!book.available)
      throw new SecretError('The vault cannot store anything: the system keychain is unavailable.')

    const scope = request.everywhere ? 'everywhere' : 'project'
    const place = await this.service.places.keyOf(caller.projectPath)
    const folder = request.folder
      ? await this.service.folderNamed(caller.projectPath, scope, request.folder)
      : null

    if (request.folder && !folder)
      throw new SecretError(
        `No ${scope === 'everywhere' ? 'shared' : 'project'} folder "${request.folder}". Call vault_list to see the folders, or leave "folder" out.`,
      )

    const values = draftValues(
      {
        id: null,
        scope,
        folder: folder?.id ?? null,
        kind: request.kind,
        title: request.title,
        urls: request.urls,
        username: request.username,
        password: request.password,
        fields: [],
        vars: request.vars,
        access: 'allow',
      },
      null,
      place,
      this.now(),
    )

    if (!values.ok) throw new SecretError(`The entry was not saved: ${values.code}.`)

    return { id: book.create(values.values), title: request.title.trim() }
  }

  /** Запись по id или названию среди видных в проекте; два с одним названием - отказ со списком. */
  private async entryOf(caller: SecretCaller, wanted: string): Promise<SecretEntry> {
    const visible = await this.service.visible(caller.projectPath)
    const byId = visible.find((entry) => entry.id === wanted)

    if (byId) return byId

    const name = wanted.trim().toLowerCase()
    const byTitle = visible.filter((entry) => entry.title.toLowerCase() === name)

    if (byTitle.length === 1 && byTitle[0]) return byTitle[0]

    if (byTitle.length > 1)
      throw new SecretError(
        `Several entries are titled "${wanted}": ${byTitle.map((entry) => entry.id).join(', ')}. Use the id.`,
      )

    throw new SecretError(
      `No vault entry "${wanted}" in this project. Call vault_list to see them.`,
    )
  }

  private async allow(
    caller: SecretCaller,
    entry: SecretEntry,
    picked: PickedField,
    use: SecretUseRequest,
    signal: AbortSignal,
  ) {
    const who = this.whoOf(caller)
    const log = (refused: boolean) =>
      this.service.book.addUse(entry.id, {
        at: this.now(),
        field: picked.label,
        purpose: use.purpose,
        where: use.where,
        who,
        refused,
      })
    const refuse = (text: string): never => {
      log(true)

      throw new SecretError(text)
    }

    if (entry.access === 'deny') refuse(`The person closed "${entry.title}" to AI.`)

    // Секрет входа - только на страницу сайта записи (логин и так виден модели).
    if (picked.secret && use.purpose === 'browser' && !siteMatches(entry.urls, use.pageUrl ?? ''))
      refuse(
        `"${entry.title}" belongs to ${entry.urls.join(', ')}; this page is ${use.where}. Its secrets go only to its own sites.`,
      )

    const chatKey = `${caller.conversationId ?? ''}\n${entry.id}`
    const asks = entry.access === 'ask' && !this.allowedChats.has(chatKey)
    const shown = picked.secret && use.shown === true

    // Доступ «спрашивать» и поле, которое покажет секрет, - один вопрос, а не две карточки.
    if (asks || shown) {
      const ask =
        this.ask ?? refuse('The person must confirm this, but the IDE cannot ask right now.')
      const answer = await ask(
        {
          caller,
          who,
          title: `${entry.title} · ${picked.label}`,
          detail: `${use.purpose}: ${use.where}`,
          ...(shown ? { reason: SHOWN_REASON } : {}),
        },
        signal,
      )

      if (!answer)
        refuse(
          shown
            ? `The focused field shows what is typed, and the person did not allow the ${picked.label} of "${entry.title}" there. Focus the password field and try again.`
            : `The person did not allow using "${entry.title}".`,
        )
      if (answer === 'chat' && asks && caller.conversationId) this.allowedChats.add(chatKey)
    }

    log(false)
  }
}
